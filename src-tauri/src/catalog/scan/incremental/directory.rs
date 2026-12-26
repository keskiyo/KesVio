use std::fs;
use std::os::windows::fs::MetadataExt;
use std::path::Path;
use std::time::UNIX_EPOCH;

const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;

pub(super) fn cached_children_are_valid(
    parent: &str,
    children: &[String],
    excluded: &[String],
    allow: impl Fn() -> bool,
) -> std::io::Result<bool> {
    for child in children {
        if !allow() {
            return Ok(false);
        }
        let child = Path::new(child);
        if child
            .parent()
            .is_none_or(|value| normalized_path(value) != parent)
            || (crate::catalog::portable::should_visit_directory(child, excluded)
                && scannable_metadata(child)?.is_none())
        {
            return Ok(false);
        }
    }
    Ok(true)
}

pub(super) fn is_reparse_point(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .is_ok_and(|metadata| has_reparse_point_attribute(metadata.file_attributes()))
}

fn scannable_metadata(path: &Path) -> std::io::Result<Option<fs::Metadata>> {
    match fs::symlink_metadata(path) {
        Ok(metadata) => Ok((metadata.is_dir()
            && !has_reparse_point_attribute(metadata.file_attributes()))
        .then_some(metadata)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

fn has_reparse_point_attribute(attributes: u32) -> bool {
    attributes & FILE_ATTRIBUTE_REPARSE_POINT != 0
}

pub(super) fn normalized_path(path: &Path) -> String {
    path.to_string_lossy().to_lowercase()
}

pub(super) fn directory_stamp(path: &Path) -> std::io::Result<Option<u128>> {
    let Some(metadata) = scannable_metadata(path)? else {
        return Ok(None);
    };
    Ok(Some(
        metadata
            .modified()?
            .duration_since(UNIX_EPOCH)
            .map_or(0, |duration| duration.as_nanos()),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn recognizes_windows_reparse_point_attribute() {
        assert!(has_reparse_point_attribute(
            FILE_ATTRIBUTE_REPARSE_POINT | 0x10
        ));
        assert!(!has_reparse_point_attribute(0x10));
    }
}
