use std::path::{Path, PathBuf};

#[derive(Debug, PartialEq, Eq)]
pub(in crate::catalog) struct SteamGame {
    pub app_id: String,
    pub name: String,
    pub install_dir: PathBuf,
}

pub(in crate::catalog) struct SteamLibraryScan {
    pub games: Vec<SteamGame>,
    pub complete: bool,
}

pub(in crate::catalog) fn parse_library_paths(value: &str) -> Vec<PathBuf> {
    let Some(entries) = parse_tree(value, "libraryfolders") else {
        return Vec::new();
    };
    let mut paths = Vec::new();
    for (key, entry) in entries {
        if !is_app_id(&key) {
            continue;
        }
        let path = match &entry {
            VdfValue::Text(path) => Some(path.as_str()),
            VdfValue::Object(fields) => text_field(fields, "path"),
        };
        if let Some(path) = path {
            paths.push(PathBuf::from(path));
        }
    }
    paths.dedup();
    paths
}

pub(in crate::catalog) fn parse_manifest(value: &str, library: &Path) -> Option<SteamGame> {
    let fields = parse_tree(value, "AppState")?;
    let app_id = text_field(&fields, "appid")
        .filter(|value| is_app_id(value))?
        .to_owned();
    let name = text_field(&fields, "name")
        .filter(|name| !name.trim().is_empty())?
        .to_owned();
    let install_dir = library
        .join("steamapps")
        .join("common")
        .join(safe_install_dir(text_field(&fields, "installdir")?)?);
    Some(SteamGame {
        app_id,
        name,
        install_dir,
    })
}
fn is_app_id(value: &str) -> bool {
    !value.is_empty() && value.chars().all(|character| character.is_ascii_digit())
}

fn safe_install_dir(value: &str) -> Option<&str> {
    let value = value.trim();
    let rejected = value.is_empty()
        || value == "."
        || value == ".."
        || value.contains('\\')
        || value.contains('/')
        || value.contains(':');
    (!rejected).then_some(value)
}

pub(in crate::catalog) fn scan_library(library: &Path) -> SteamLibraryScan {
    let Ok(entries) = std::fs::read_dir(library.join("steamapps")) else {
        return SteamLibraryScan {
            games: Vec::new(),
            complete: false,
        };
    };
    let mut games = Vec::new();
    let mut complete = true;
    for entry in entries {
        let Ok(entry) = entry else {
            complete = false;
            continue;
        };
        let path = entry.path();
        let is_manifest = path
            .file_name()
            .and_then(|value| value.to_str())
            .is_some_and(|name| name.starts_with("appmanifest_") && name.ends_with(".acf"));
        if !is_manifest {
            continue;
        }
        match std::fs::read_to_string(path)
            .ok()
            .and_then(|value| parse_manifest(&value, library))
        {
            Some(game) => games.push(game),
            None => complete = false,
        }
    }
    SteamLibraryScan { games, complete }
}

pub(in crate::catalog) fn installed_libraries(
    previous: &[crate::catalog::AppInfo],
) -> (Vec<PathBuf>, bool) {
    let previous = previous
        .iter()
        .filter_map(cached_library_root)
        .collect::<Vec<_>>();
    match crate::platform::windows::steam_registry::try_install_root() {
        Ok(Some(main)) if main.is_absolute() => discover_libraries(main, &previous),
        Ok(None) => (Vec::new(), true),
        Ok(Some(_)) | Err(_) => (previous, false),
    }
}

fn cached_library_root(app: &crate::catalog::AppInfo) -> Option<PathBuf> {
    let path = Path::new(app.install_location.as_deref()?);
    if !path.is_absolute() || app.source_kind != crate::catalog::SourceKind::Steam {
        return None;
    }
    let common = path.parent()?;
    let steamapps = common.parent()?;
    (common.file_name()?.eq_ignore_ascii_case("common")
        && steamapps.file_name()?.eq_ignore_ascii_case("steamapps"))
    .then(|| steamapps.parent().map(Path::to_path_buf))
    .flatten()
}

fn discover_libraries(main: PathBuf, previous: &[PathBuf]) -> (Vec<PathBuf>, bool) {
    let (mut libraries, complete) =
        match std::fs::read_to_string(main.join("steamapps").join("libraryfolders.vdf")) {
            Ok(value) => {
                let paths = parse_library_paths(&value);
                let complete = complete_library_tree(&value)
                    && !paths.is_empty()
                    && paths.iter().all(|path| path.is_absolute());
                (
                    paths
                        .into_iter()
                        .filter(|path| path.is_absolute())
                        .collect::<Vec<_>>(),
                    complete,
                )
            }
            Err(error) => (
                Vec::new(),
                error.kind() == std::io::ErrorKind::NotFound
                    && previous.iter().all(|root| {
                        root.to_string_lossy()
                            .eq_ignore_ascii_case(&main.to_string_lossy())
                    }),
            ),
        };
    libraries.push(main);
    if !complete {
        libraries.extend(previous.iter().cloned());
    }
    libraries.sort_by_cached_key(|path| path.to_string_lossy().to_lowercase());
    libraries.dedup_by(|left, right| {
        left.to_string_lossy()
            .eq_ignore_ascii_case(&right.to_string_lossy())
    });
    (libraries, complete)
}

fn complete_library_tree(value: &str) -> bool {
    parse_tree(value, "libraryfolders").is_some_and(|entries| {
        entries
            .into_iter()
            .filter(|(key, _)| is_app_id(key))
            .all(|(_, entry)| match entry {
                VdfValue::Text(path) => !path.is_empty(),
                VdfValue::Object(fields) => {
                    text_field(&fields, "path").is_some_and(|path| !path.is_empty())
                }
            })
    })
}

enum VdfValue {
    Text(String),
    Object(Vec<(String, VdfValue)>),
}

fn text_field<'a>(fields: &'a [(String, VdfValue)], key: &str) -> Option<&'a str> {
    let mut matches = fields
        .iter()
        .filter(|(name, _)| name.eq_ignore_ascii_case(key));
    let (_, VdfValue::Text(value)) = matches.next()? else {
        return None;
    };
    matches.next().is_none().then_some(value.as_str())
}

fn parse_tree(value: &str, root: &str) -> Option<Vec<(String, VdfValue)>> {
    let mut chars = value.trim_start_matches('\u{feff}').chars().peekable();
    if !read_quoted(&mut chars)?.eq_ignore_ascii_case(root) {
        return None;
    }
    let entries = read_object(&mut chars, 0)?;
    skip_space(&mut chars);
    chars.next().is_none().then_some(entries)
}

fn skip_space(chars: &mut std::iter::Peekable<std::str::Chars<'_>>) {
    while chars
        .peek()
        .is_some_and(|character| character.is_whitespace())
    {
        chars.next();
    }
}

fn read_object(
    chars: &mut std::iter::Peekable<std::str::Chars<'_>>,
    depth: usize,
) -> Option<Vec<(String, VdfValue)>> {
    if depth >= 64 {
        return None;
    }
    skip_space(chars);
    if chars.next()? != '{' {
        return None;
    }
    let mut fields = Vec::new();
    loop {
        skip_space(chars);
        if chars.peek() == Some(&'}') {
            chars.next();
            return Some(fields);
        }
        let key = read_quoted(chars)?;
        skip_space(chars);
        let value = if chars.peek() == Some(&'{') {
            VdfValue::Object(read_object(chars, depth + 1)?)
        } else {
            VdfValue::Text(read_quoted(chars)?)
        };
        fields.push((key, value));
    }
}

fn read_quoted(chars: &mut std::iter::Peekable<std::str::Chars<'_>>) -> Option<String> {
    skip_space(chars);
    if chars.next()? != '"' {
        return None;
    }
    let mut value = String::new();
    while let Some(character) = chars.next() {
        match character {
            '"' => return Some(value),
            '\\' => match chars.next()? {
                '\\' => value.push('\\'),
                '"' => value.push('"'),
                other => {
                    value.push('\\');
                    value.push(other);
                }
            },
            other => value.push(other),
        }
    }
    None
}
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_all_steam_library_paths_without_assuming_drive_letters() {
        let paths = parse_library_paths(
            r#""libraryfolders"
            {
                "0" { "path" "C:\\Program Files (x86)\\Steam" }
                "1" { "path" "E:\\My Games\\SteamLibrary" }
            }"#,
        );

        assert_eq!(
            paths,
            vec![
                PathBuf::from(r"C:\Program Files (x86)\Steam"),
                PathBuf::from(r"E:\My Games\SteamLibrary"),
            ]
        );
    }

    #[test]
    fn reads_game_identity_from_manifest() {
        let game = parse_manifest(
            r#""AppState" { "appid" "2183900" "name" "Warhammer 40,000: Space Marine 2" "installdir" "Space Marine 2" }"#,
            Path::new(r"D:\SteamLibrary"),
        ).unwrap();

        assert_eq!(game.app_id, "2183900");
        assert_eq!(game.name, "Warhammer 40,000: Space Marine 2");
        assert_eq!(
            game.install_dir,
            PathBuf::from(r"D:\SteamLibrary\steamapps\common\Space Marine 2")
        );
    }

    #[test]
    fn a_manifest_cannot_move_a_game_outside_the_library() {
        for hostile in [
            r"C:\Windows\System32",
            r"..\..\..\Windows",
            "../../etc",
            r"sub\dir",
            "",
            "..",
        ] {
            let manifest =
                format!(r#""AppState" {{ "appid" "1" "name" "Evil" "installdir" "{hostile}" }}"#);
            assert!(
                parse_manifest(&manifest, Path::new(r"D:\SteamLibrary")).is_none(),
                "installdir {hostile:?} must be refused"
            );
        }
    }

    #[test]
    fn a_manifest_with_a_non_numeric_app_id_is_refused() {
        for hostile in ["1/../install/999", "abc", "1 2", "", "rungameid/1\" \"x"] {
            let manifest = format!(
                r#""AppState" {{ "appid" "{hostile}" "name" "Evil" "installdir" "Game" }}"#
            );
            assert!(
                parse_manifest(&manifest, Path::new(r"D:\SteamLibrary")).is_none(),
                "appid {hostile:?} must be refused"
            );
        }
    }

    #[test]
    fn a_manifest_still_accepts_an_ordinary_folder_name() {
        let game = parse_manifest(
            r#""AppState" { "appid" "42" "name" "Game" "installdir" "Space Marine 2" }"#,
            Path::new(r"D:\SteamLibrary"),
        )
        .unwrap();

        assert_eq!(
            game.install_dir,
            PathBuf::from(r"D:\SteamLibrary\steamapps\common\Space Marine 2")
        );
    }

    #[test]
    fn scans_every_manifest_in_a_library() {
        let library = tempfile::tempdir().unwrap();
        let steamapps = library.path().join("steamapps");
        std::fs::create_dir_all(&steamapps).unwrap();
        std::fs::write(
            steamapps.join("appmanifest_1942280.acf"),
            r#""AppState" { "appid" "1942280" "name" "Brotato" "installdir" "Brotato" }"#,
        )
        .unwrap();

        let games = scan_library(library.path());

        assert!(games.complete);
        assert_eq!(games.games.len(), 1);
        assert_eq!(games.games[0].name, "Brotato");
    }

    #[test]
    fn an_invalid_manifest_marks_the_library_incomplete() {
        let library = tempfile::tempdir().unwrap();
        let steamapps = library.path().join("steamapps");
        std::fs::create_dir_all(&steamapps).unwrap();
        std::fs::write(steamapps.join("appmanifest_1.acf"), [0xFF]).unwrap();

        let scan = scan_library(library.path());

        assert!(!scan.complete);
        assert!(scan.games.is_empty());
    }

    #[test]
    fn unreadable_steam_library_list_is_not_a_complete_inventory() {
        let main = tempfile::tempdir().unwrap();
        let steamapps = main.path().join("steamapps");
        std::fs::create_dir_all(steamapps.join("libraryfolders.vdf")).unwrap();
        let secondary = PathBuf::from(r"D:\SteamLibrary");
        let (paths, complete) =
            discover_libraries(main.path().to_path_buf(), std::slice::from_ref(&secondary));
        assert!(!complete);
        assert!(paths.contains(&secondary));
    }

    #[test]
    fn absent_library_list_is_valid_only_when_no_secondary_library_was_known() {
        let main = tempfile::tempdir().unwrap();
        let path = main.path().to_path_buf();
        let (paths, complete) = discover_libraries(path.clone(), &[]);
        assert!(complete);
        assert_eq!(paths, vec![path.clone()]);
        let secondary = PathBuf::from(r"D:\SteamLibrary");
        let (paths, complete) = discover_libraries(path, std::slice::from_ref(&secondary));
        assert!(!complete);
        assert!(paths.contains(&secondary));
    }

    #[test]
    fn successful_library_listing_replaces_old_secondary_paths() {
        let main = tempfile::tempdir().unwrap();
        let steamapps = main.path().join("steamapps");
        std::fs::create_dir_all(&steamapps).unwrap();
        std::fs::write(
            steamapps.join("libraryfolders.vdf"),
            r#""libraryfolders" { "0" { "path" "C:\\NewSteam" } }"#,
        )
        .unwrap();
        let previous = PathBuf::from(r"D:\OldSteam");
        let (paths, complete) =
            discover_libraries(main.path().to_path_buf(), std::slice::from_ref(&previous));
        assert!(complete);
        assert!(paths.contains(&PathBuf::from(r"C:\NewSteam")));
        assert!(!paths.contains(&previous));
    }

    #[test]
    fn cache_library_exclusion_comes_from_steam_source_install_location() {
        let mut game = crate::app_state::cached_app("Game", "steam://rungameid/1");
        game.install_location = Some(r"D:\SteamLibrary\steamapps\common\Game".into());
        game.source_kind = crate::catalog::SourceKind::Steam;
        assert_eq!(
            cached_library_root(&game),
            Some(PathBuf::from(r"D:\SteamLibrary"))
        );
        game.source_kind = crate::catalog::SourceKind::Portable;
        assert_eq!(cached_library_root(&game), None);
    }

    #[test]
    fn truncated_library_list_cannot_erase_a_cached_secondary() {
        let main = tempfile::tempdir().unwrap();
        let steamapps = main.path().join("steamapps");
        std::fs::create_dir_all(&steamapps).unwrap();
        std::fs::write(
            steamapps.join("libraryfolders.vdf"),
            r#""libraryfolders" { "0" { "path" "C:\\NewSteam" }"#,
        )
        .unwrap();
        let previous = PathBuf::from(r"D:\OldSteam");
        let (paths, complete) =
            discover_libraries(main.path().to_path_buf(), std::slice::from_ref(&previous));
        assert!(!complete);
        assert!(paths.contains(&previous));
    }

    #[test]
    fn complete_library_tree_accepts_escaped_quotes_and_braces_in_strings() {
        let value = r#""libraryfolders" { "0" { "path" "C:\\Steam" "label" "a\"b}" } }"#;
        assert!(complete_library_tree(value));
        assert_eq!(parse_library_paths(value), vec![PathBuf::from(r"C:\Steam")]);
        for malformed in [
            r#""libraryfolders" { "0" { "path" "C:\\Steam" } "1" }"#,
            r#""libraryfolders" { "0" { "path" "C:\\Steam" } "1" { "path" "D:\\Steam"#,
            r#""unrelated" { "0" { "path" "C:\\Steam" } }"#,
        ] {
            assert!(!complete_library_tree(malformed));
        }
    }
    #[test]
    fn regression_library_path_values_only_come_from_library_entries() {
        let contents =
            r#""libraryfolders" { "0" { "path" "C:\\Steam" "label" "path" "apps" { "1" "2" } } }"#;
        assert_eq!(
            parse_library_paths(contents),
            vec![PathBuf::from(r"C:\Steam")]
        );
        assert_eq!(
            parse_library_paths(r#""libraryfolders" { "1" "D:\\Steam" }"#),
            vec![PathBuf::from(r"D:\Steam")]
        );
    }

    #[test]
    fn regression_truncated_manifest_cannot_mark_library_complete() {
        let library = tempfile::tempdir().unwrap();
        let steamapps = library.path().join("steamapps");
        std::fs::create_dir_all(&steamapps).unwrap();
        std::fs::write(
            steamapps.join("appmanifest_101.acf"),
            r#""AppState" { "appid" "101" "name" "Synthetic" "installdir" "SyntheticGame""#,
        )
        .unwrap();
        let result = scan_library(library.path());
        assert!(!result.complete);
        assert!(result.games.is_empty());
    }
    #[test]
    fn only_direct_manifest_fields_count_and_escaped_names_are_decoded() {
        let root = Path::new(r"D:\Steam");
        let value = r#""AppState" { "nested" { "appid" "99" "name" "Nested" "installdir" "Wrong" } "appid" "5" "name" "Game \"quoted\"" "installdir" "Right" }"#;
        let game = parse_manifest(value, root).unwrap();
        assert_eq!(game.app_id, "5");
        assert_eq!(game.name, "Game \"quoted\"");
        assert!(game.install_dir.ends_with("Right"));
        assert!(parse_manifest(
            r#""AppState" { "nested" { "appid" "99" "name" "Nested" "installdir" "Wrong" } }"#,
            root
        )
        .is_none());
        assert!(parse_manifest(
            r#""AppState" { "appid" "5" "appid" "6" "name" "Game" "installdir" "Game" }"#,
            root
        )
        .is_none());
    }

    #[test]
    fn empty_library_is_complete_but_invalid_numeric_entry_is_not() {
        let library = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(library.path().join("steamapps")).unwrap();
        assert!(scan_library(library.path()).complete);
        assert!(scan_library(library.path()).games.is_empty());
        assert!(parse_library_paths(r#""libraryfolders" {}"#).is_empty());
        assert!(!complete_library_tree(
            r#""libraryfolders" { "0" { "label" "path" } }"#
        ));
    }
    #[test]
    fn regression_blank_name_marks_library_incomplete() {
        let library = tempfile::tempdir().unwrap();
        let steamapps = library.path().join("steamapps");
        std::fs::create_dir_all(&steamapps).unwrap();
        std::fs::write(
            steamapps.join("appmanifest_1.acf"),
            r#""AppState" { "appid" "1" "name" "Known game" "installdir" "KnownGame" }"#,
        )
        .unwrap();
        assert!(scan_library(library.path()).complete);
        for blank in ["", "  \t "] {
            std::fs::write(
                steamapps.join("appmanifest_1.acf"),
                format!(
                    r#""AppState" {{ "appid" "1" "name" "{blank}" "installdir" "KnownGame" }}"#
                ),
            )
            .unwrap();
            let scanned = scan_library(library.path());
            assert!(!scanned.complete);
            assert!(scanned.games.is_empty());
        }
    }
}
