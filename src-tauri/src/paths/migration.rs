use sha2::{Digest, Sha256};
use std::fs::{self, File, Metadata};
use std::io::{self, ErrorKind};
use std::os::windows::fs::{MetadataExt, OpenOptionsExt};
use std::path::Path;

const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
const FILE_SHARE_READ: u32 = 1;

pub(super) const DOCUMENTS: &[&str] = &[
    "apps-cache.json",
    "apps-cache.json.bak",
    "scan-settings.json",
    "global-shortcut.json",
    "window-state.json",
];

pub(super) fn inspect(path: &Path) -> io::Result<Option<Metadata>> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 => {
            Err(ErrorKind::InvalidInput.into())
        }
        Ok(meta) => Ok(Some(meta)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

pub(super) fn directory(path: &Path) -> io::Result<bool> {
    match inspect(path)? {
        Some(meta) if !meta.is_dir() => Err(ErrorKind::NotADirectory.into()),
        meta => Ok(meta.is_some()),
    }
}

pub(super) fn digest(mut file: &File) -> io::Result<[u8; 32]> {
    let mut hash = Sha256::new();
    io::copy(&mut file, &mut hash)?;
    Ok(hash.finalize().into())
}

pub(super) fn open_source(path: &Path) -> io::Result<File> {
    let file = File::options()
        .read(true)
        .share_mode(FILE_SHARE_READ)
        .custom_flags(0x00200000)
        .open(path)?;
    if file.metadata()?.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
        return Err(ErrorKind::InvalidInput.into());
    }
    crate::platform::windows::storage_owner::check(&file)?;
    Ok(file)
}

#[cfg(test)]
fn copy_documents(destination: &Path, previous: &Path) -> io::Result<usize> {
    if directory(destination)? || !directory(previous)? {
        return Ok(0);
    }
    migrate(destination, Some(previous), b"test", |_| Ok(()))
}

pub(super) fn migrate(
    destination: &Path,
    previous: Option<&Path>,
    receipt: &[u8],
    validate: impl FnOnce(&Path) -> io::Result<()>,
) -> io::Result<usize> {
    if directory(destination)? {
        return Err(ErrorKind::AlreadyExists.into());
    }
    let parent = destination.parent().ok_or(ErrorKind::InvalidInput)?;
    if !directory(parent)? {
        return Err(ErrorKind::NotFound.into());
    }
    let mut files = Vec::new();
    if let Some(previous) = previous {
        for &name in DOCUMENTS {
            let path = previous.join(name);
            let Some(meta) = inspect(&path)? else {
                continue;
            };
            if !meta.is_file() {
                return Err(ErrorKind::InvalidData.into());
            }
            let source = open_source(&path)?;
            files.push((name, source));
        }
        if files.is_empty() {
            return Err(ErrorKind::NotFound.into());
        }
    }
    let stage = parent.join(format!(
        ".migration-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_err(io::Error::other)?
            .as_nanos()
    ));
    fs::create_dir(&stage)?;
    let mut created = Vec::new();
    let result = (|| {
        let marker = stage.join("layout.json");
        let mut output = crate::platform::windows::storage_owner::create_new(&marker)?;
        created.push(marker);
        std::io::Write::write_all(&mut output, receipt)?;
        output.sync_all()?;
        drop(output);
        #[cfg(test)]
        interruption::checkpoint("receipt");
        publish(&stage, destination, &mut files, &mut created, validate)
    })();
    if result.is_err() {
        for path in created {
            let _ = fs::remove_file(path);
        }
        let _ = fs::remove_dir(&stage);
    }
    result
}

fn publish(
    stage: &Path,
    destination: &Path,
    files: &mut [(&str, File)],
    created: &mut Vec<std::path::PathBuf>,
    validate: impl FnOnce(&Path) -> io::Result<()>,
) -> io::Result<usize> {
    use std::io::Seek;
    for (name, source) in files.iter_mut() {
        let target = stage.join(*name);
        let mut output = crate::platform::windows::storage_owner::create_new(&target)?;
        created.push(target.clone());
        io::copy(source, &mut output)?;
        output.sync_all()?;
        drop(output);
        source.rewind()?;
        if digest(source)? != digest(&File::open(target)?)? {
            return Err(ErrorKind::InvalidData.into());
        }
        #[cfg(test)]
        interruption::checkpoint(name);
    }
    validate(stage)?;
    #[cfg(test)]
    interruption::checkpoint("validated");
    fs::rename(stage, destination)?;
    #[cfg(test)]
    interruption::checkpoint("published");
    Ok(files.len())
}

#[cfg(test)]
mod interruption;
#[cfg(test)]
mod tests;
