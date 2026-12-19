use super::{directory, inspect, migration, open_source, Inventory, DOCUMENTS};
use std::io;
use std::path::Path;

#[derive(Debug, PartialEq, Eq)]
pub(super) enum Source {
    Empty,
    Beside,
    Roaming,
    Confirm,
    Conflict,
}

pub(super) fn select(beside: &Inventory, roaming: &Inventory, automatic: bool) -> Source {
    match (beside.is_empty(), roaming.is_empty()) {
        (true, true) => Source::Empty,
        (false, false) if beside != roaming => Source::Conflict,
        _ if !automatic => Source::Confirm,
        (true, _) => Source::Roaming,
        _ => Source::Beside,
    }
}

pub(super) fn inventory(path: &Path) -> io::Result<Inventory> {
    let mut result = Inventory::new();
    if directory(path)? {
        for &name in DOCUMENTS {
            let item = path.join(name);
            if inspect(&item)?.is_some() {
                let file = open_source(&item)?;
                result.insert(name.to_string(), migration::digest(&file)?);
            }
        }
    }
    Ok(result)
}
