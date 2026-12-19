use std::fs;
use std::os::windows::fs::MetadataExt;
use std::path::Path;
use std::time::UNIX_EPOCH;

const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;

pub(super) fn cached_children_are_valid(parent: &str, children: &[String]) -> bool {
    children.iter().all(|child| {
        let child = Path::new(child);
        scannable_metadata(child).is_some()
            && child
                .parent()
                .is_some_and(|value| normalized_path(value) == parent)
    })
}

pub(super) fn is_reparse_point(path: &Path) -> bool {
    fs::symlink_metadata(path)
        .is_ok_and(|metadata| has_reparse_point_attribute(metadata.file_attributes()))
}

fn scannable_metadata(path: &Path) -> Option<fs::Metadata> {
    fs::symlink_metadata(path).ok().filter(|metadata| {
        metadata.is_dir() && !has_reparse_point_attribute(metadata.file_attributes())
    })
}

fn has_reparse_point_attribute(attributes: u32) -> bool {
    attributes & FILE_ATTRIBUTE_REPARSE_POINT != 0
}

pub(super) fn normalized_path(path: &Path) -> String {
    path.to_string_lossy().to_lowercase()
}

pub(super) fn directory_stamp(path: &Path) -> Option<u128> {
    let metadata = scannable_metadata(path)?;
    Some(
        metadata
            .modified()
            .ok()
            .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
            .map_or(0, |duration| duration.as_nanos()),
    )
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
