use std::fs;
use std::path::Path;

const RETIRED_DOCUMENTS: &[&str] = &["uninstall-history.json", "uninstall-history.json.tmp"];

pub(super) fn remove_retired_documents(directory: &Path) -> usize {
    RETIRED_DOCUMENTS
        .iter()
        .map(|name| directory.join(name))
        .filter(|path| path.is_file() && fs::remove_file(path).is_ok())
        .count()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_retired_history_is_removed_and_nothing_else_is_touched() {
        let directory = tempfile::tempdir().unwrap();
        fs::write(directory.path().join("uninstall-history.json"), "[]").unwrap();
        fs::write(directory.path().join("uninstall-history.json.tmp"), "[]").unwrap();
        fs::write(directory.path().join("apps-cache.json"), "{}").unwrap();

        assert_eq!(remove_retired_documents(directory.path()), 2);

        assert!(!directory.path().join("uninstall-history.json").exists());
        assert!(!directory.path().join("uninstall-history.json.tmp").exists());
        assert!(directory.path().join("apps-cache.json").is_file());
    }

    #[test]
    fn removing_a_retired_history_twice_is_not_an_error() {
        let directory = tempfile::tempdir().unwrap();

        assert_eq!(remove_retired_documents(directory.path()), 0);
        assert_eq!(remove_retired_documents(directory.path()), 0);
    }
}
