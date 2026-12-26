use super::migration::{self, directory, inspect, open_source, DOCUMENTS};
use crate::platform::windows::storage_prompt;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{self, ErrorKind};
use std::os::windows::fs::OpenOptionsExt;
use std::path::Path;

type Inventory = BTreeMap<String, [u8; 32]>;

#[derive(Serialize, Deserialize)]
struct Receipt {
    version: u32,
    beside: Inventory,
    roaming: Inventory,
}

mod source;
use source::{inventory, select, Source};

fn ensure_dir(path: &Path) -> io::Result<()> {
    if !directory(path)? {
        fs::create_dir(path)?;
    }
    Ok(())
}

pub(super) fn prepare(
    root: &Path,
    legacy: &Path,
    roaming: &Path,
    isolated: bool,
    automatic: bool,
) -> io::Result<File> {
    prepare_with_confirmation(
        root,
        legacy,
        roaming,
        isolated,
        automatic,
        storage_prompt::keep_current,
    )
}

fn prepare_with_confirmation(
    root: &Path,
    legacy: &Path,
    roaming: &Path,
    isolated: bool,
    automatic: bool,
    mut keep_current: impl FnMut() -> io::Result<bool>,
) -> io::Result<File> {
    ensure_dir(root)?;
    let lock = root.join("storage.lock");
    inspect(&lock)?;
    let lease = File::options()
        .write(true)
        .create(true)
        .truncate(false)
        .share_mode(0)
        .open(lock)?;
    let data = root.join("data");
    let marker = data.join("layout.json");
    directory(&root.join("logs"))?;
    if directory(&data)? {
        directory(&data.join("icons"))?;
        for name in DOCUMENTS {
            inspect(&data.join(name))?;
        }
        let meta = inspect(&marker)?.ok_or(ErrorKind::InvalidData)?;
        if meta.len() > 8192 {
            return Err(ErrorKind::InvalidData.into());
        }
        let saved: Receipt = serde_json::from_reader(open_source(&marker)?)?;
        if saved.version != 1 {
            return Err(ErrorKind::Unsupported.into());
        }
        if !isolated {
            if legacy != root && directory(legacy)? {
                check_changed(&legacy.join("data"), &saved.beside, &mut keep_current)?;
            }
            check_changed(roaming, &saved.roaming, &mut keep_current)?;
        }
        return Ok(lease);
    }
    let old = legacy.join("data");
    let beside = if legacy != root && directory(legacy)? {
        inventory(&old)?
    } else {
        Inventory::new()
    };
    let roaming_set = if isolated {
        Inventory::new()
    } else {
        inventory(roaming)?
    };
    let source = match select(&beside, &roaming_set, automatic) {
        Source::Empty => None,
        Source::Beside => Some(old.as_path()),
        Source::Roaming => Some(roaming),
        Source::Conflict => Some(if storage_prompt::choose_beside()? {
            old.as_path()
        } else {
            roaming
        }),
        Source::Confirm => {
            storage_prompt::restore(beside.is_empty())?.then_some(if beside.is_empty() {
                roaming
            } else {
                old.as_path()
            })
        }
    };
    let expected = source
        .map(|path| {
            if path == old {
                beside.clone()
            } else {
                roaming_set.clone()
            }
        })
        .unwrap_or_default();
    let receipt = Receipt {
        version: 1,
        beside,
        roaming: roaming_set,
    };
    let bytes = serde_json::to_vec(&receipt)?;
    migration::migrate(&data, source, &bytes, |stage| {
        if inventory(stage)? != expected {
            return Err(ErrorKind::InvalidData.into());
        }
        super::validation::validate(stage)?;
        if let Some(previous) = source {
            super::icons::preserve(previous, stage);
        }
        Ok(())
    })?;
    Ok(lease)
}

fn check_changed(
    path: &Path,
    saved: &Inventory,
    keep_current: &mut impl FnMut() -> io::Result<bool>,
) -> io::Result<()> {
    let observed = inventory(path)?;
    if !observed.is_empty() && &observed != saved && !keep_current()? {
        return Err(ErrorKind::Interrupted.into());
    }
    Ok(())
}

#[cfg(test)]
mod isolation;
#[cfg(test)]
mod tests;
