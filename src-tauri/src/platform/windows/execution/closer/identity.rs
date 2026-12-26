use super::super::protected::{close_risk, CloseRisk};
use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use windows::Win32::Globalization::{CompareStringOrdinal, CSTR_EQUAL};

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct CloseTarget {
    pub executable: PathBuf,
    pub install_root: Option<PathBuf>,
}

impl CloseTarget {
    pub(crate) fn new(executable: PathBuf, install_root: Option<PathBuf>) -> Self {
        Self {
            executable,
            install_root,
        }
    }
}

static SHARED_CONTAINERS: &[&str] = &[
    r"\program files",
    r"\program files (x86)",
    r"\program files\windowsapps",
    r"\programdata",
    r"\windows",
    r"\users",
    r"\appdata",
    r"\appdata\local",
    r"\appdata\locallow",
    r"\appdata\roaming",
    r"\appdata\local\programs",
    r"\desktop",
    r"\downloads",
    r"\documents",
    r"\temp",
];

pub(super) fn is_instance_of(image: &str, target: &CloseTarget) -> bool {
    let image = normalize(image);
    if close_risk(Path::new(&image)) != CloseRisk::Safe {
        return false;
    }
    if ordinal_path_eq(&image, &normalize(&target.executable.to_string_lossy())) {
        return true;
    }
    target
        .install_root
        .as_deref()
        .map(|root| normalize(&root.to_string_lossy()))
        .filter(|root| is_specific_enough(root))
        .is_some_and(|root| is_within(&image, &root))
}

pub(super) fn ordinal_path_eq(left: &str, right: &str) -> bool {
    if left.is_ascii() && right.is_ascii() {
        return left.eq_ignore_ascii_case(right);
    }
    let left: Vec<u16> = left.encode_utf16().collect();
    let right: Vec<u16> = right.encode_utf16().collect();
    // SAFETY: both UTF-16 slices are live; the wrapper passes their exact lengths.
    unsafe { CompareStringOrdinal(&left, &right, true) == CSTR_EQUAL }
}

pub(crate) fn targets_overlap(left: &CloseTarget, right: &CloseTarget) -> bool {
    let left_image = left.executable.to_string_lossy();
    let right_image = right.executable.to_string_lossy();
    ordinal_path_eq(&normalize(&left_image), &normalize(&right_image))
        || is_instance_of(&left_image, right)
        || is_instance_of(&right_image, left)
}
fn normalize(path: &str) -> String {
    let mut result = String::with_capacity(path.len());
    let mut previous_separator = false;
    for character in path.trim().trim_matches('"').chars() {
        let character = if character == '/' { '\\' } else { character };
        if character == '\\' {
            if previous_separator {
                continue;
            }
            previous_separator = true;
        } else {
            previous_separator = false;
        }
        result.push(character.to_ascii_lowercase());
    }
    result.trim_end_matches('\\').to_string()
}

fn is_specific_enough(root: &str) -> bool {
    let segments = root.split('\\').filter(|part| !part.is_empty()).count();
    if !root.is_ascii() || segments < 3 {
        return false;
    }
    if is_windows_directory(root) {
        return false;
    }
    !SHARED_CONTAINERS
        .iter()
        .any(|container| root.ends_with(container))
}

fn is_windows_directory(path: &str) -> bool {
    path.split('\\')
        .filter(|part| !part.is_empty())
        .nth(1)
        .is_some_and(|part| part == "windows")
}

fn is_within(image: &str, root: &str) -> bool {
    if image
        .strip_prefix(root)
        .is_some_and(|rest| rest.starts_with('\\'))
    {
        return true;
    }
    let Some(image) = packaged_install_path(image) else {
        return false;
    };
    let Some(root) = packaged_install_path(root) else {
        return false;
    };
    image
        .strip_prefix(&root)
        .is_some_and(|rest| rest.starts_with('\\'))
}

fn packaged_install_path(path: &str) -> Option<String> {
    let (parent, rest) = path.split_once(r"\windowsapps\")?;
    let (package, child) = rest.split_once('\\').unwrap_or((rest, ""));
    let mut parts = package.splitn(5, '_');
    let name = parts.next()?;
    let version = parts.next()?;
    let architecture = parts.next()?;
    let resource_id = parts.next()?;
    let publisher = parts.next()?;
    if version.split('.').count() != 4
        || !version
            .split('.')
            .all(|part| !part.is_empty() && part.chars().all(|c| c.is_ascii_digit()))
        || name.is_empty()
        || architecture.is_empty()
        || publisher.is_empty()
    {
        return None;
    }
    let normalized =
        format!(r"{parent}\windowsapps\{name}__{architecture}_{resource_id}_{publisher}");
    Some(if child.is_empty() {
        normalized
    } else {
        format!(r"{normalized}\{child}")
    })
}

fn scope_key(normalized: &str) -> String {
    let mut key = packaged_install_path(normalized).unwrap_or_else(|| normalized.to_owned());
    if key.is_ascii() {
        key.make_ascii_uppercase();
        key
    } else {
        key.to_uppercase()
    }
}

pub(crate) fn exclusively_owned_roots<'a>(
    targets: impl Iterator<Item = (&'a str, Option<&'a str>)>,
) -> HashSet<String> {
    let targets: Vec<_> = targets
        .map(|(path, root)| (normalize(path), root))
        .collect();
    let mut owners: HashMap<String, Option<&str>> = targets
        .iter()
        .filter_map(|(path, root)| {
            root.filter(|root| root.is_ascii())
                .map(|root| (scope_key(&normalize(root)), Some(path.as_str())))
        })
        .collect();
    for (path, _) in &targets {
        let scoped = scope_key(path);
        let mut current = scoped.as_str();
        while let Some((parent, _)) = current.rsplit_once('\\') {
            if let Some(owner) = owners.get_mut(parent) {
                if owner.is_some_and(|owner| owner != path.as_str()) {
                    *owner = None;
                }
            }
            current = parent;
        }
    }
    targets
        .iter()
        .filter_map(|(_, root)| {
            let root = root.filter(|root| root.is_ascii())?;
            owners
                .get(&scope_key(&normalize(root)))
                .is_some_and(Option::is_some)
                .then(|| root.to_owned())
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn protection_detects_same_image_and_dedicated_scope_overlap_only() {
        let editor = CloseTarget::new(PathBuf::from(r"C:\Tools\Editor\editor.exe"), None);
        let same = CloseTarget::new(PathBuf::from(r"c:\tools\EDITOR\EDITOR.exe"), None);
        let group = target(r"C:\Tools\Editor\launcher.exe", r"C:\Tools\Editor");
        let sibling = CloseTarget::new(PathBuf::from(r"C:\Tools\Editor 2\editor.exe"), None);
        assert!(targets_overlap(&editor, &same));
        assert!(targets_overlap(&editor, &group));
        assert!(targets_overlap(&group, &editor));
        assert!(!targets_overlap(&editor, &sibling));
    }
    #[test]
    fn unicode_installation_roots_require_exact_executable_matching() {
        let a = target(r"C:\Company\Продукт\A.exe", r"C:\Company\Продукт");
        assert!(is_instance_of(r"C:\Company\Продукт\A.exe", &a));
        assert!(!is_instance_of(r"C:\Company\Продукт\B.exe", &a));
        let exclusive = exclusively_owned_roots(
            [
                (r"C:\Company\Продукт\A.exe", Some(r"C:\Company\Продукт")),
                (r"C:\Company\продукт\B.exe", Some(r"C:\Company\продукт")),
            ]
            .into_iter(),
        );
        assert!(exclusive.is_empty());
    }

    #[test]
    fn unicode_case_aliases_conservatively_narrow_ascii_roots() {
        let exclusive = exclusively_owned_roots(
            [
                (r"C:\Company\I\A.exe", Some(r"C:\Company\I")),
                (r"C:\Company\ı\B.exe", None),
            ]
            .into_iter(),
        );
        assert!(exclusive.is_empty());
    }

    #[test]
    fn unrelated_installed_versions_are_not_the_same_installation() {
        let tool = target(r"C:\Apps\Tool 1.0\tool.exe", r"C:\Apps\Tool 1.0");
        assert!(!is_instance_of(r"C:\Apps\Tool 2.0\tool.exe", &tool));
    }

    #[test]
    fn a_protected_image_never_belongs_to_a_close_group() {
        let tool = target(r"C:\Apps\Tool\tool.exe", r"C:\Apps\Tool");
        assert!(!is_instance_of(r"C:\Apps\Tool\explorer.exe", &tool));
    }

    fn target(executable: &str, install_root: &str) -> CloseTarget {
        CloseTarget::new(PathBuf::from(executable), Some(PathBuf::from(install_root)))
    }

    #[test]
    fn matches_the_same_executable_whatever_the_path_style() {
        let editor = target(
            r"C:\Program Files\Editor\editor.exe",
            r"C:\Program Files\Editor",
        );

        assert!(is_instance_of(
            r"c:\program files\editor\EDITOR.EXE",
            &editor
        ));
        assert!(is_instance_of(
            "C:/Program Files/Editor/editor.exe",
            &editor
        ));
        assert!(is_instance_of(
            r"C:\Program Files\\Editor\editor.exe",
            &editor
        ));
    }

    #[test]
    fn unicode_exact_executable_uses_ordinal_case_without_expanding_group() {
        let app = target("C:\\Apps\\\u{0410}\\\u{0411}.exe", "C:\\Apps\\\u{0410}");
        assert!(is_instance_of("c:\\apps\\\u{0430}\\\u{0431}.EXE", &app));
        assert!(!is_instance_of("C:\\Apps\\\u{0410}\\other.exe", &app));
        let sharp_s = target("C:\\Apps\\Stra\u{00df}e.exe", "C:\\Apps");
        assert!(!is_instance_of("C:\\Apps\\Strasse.exe", &sharp_s));
        let expanded = target("C:\\Apps\\Strasse.exe", "C:\\Apps");
        assert!(!targets_overlap(&sharp_s, &expanded));
        let lower = target("c:\\apps\\\u{0430}\\\u{0431}.EXE", "c:\\apps\\\u{0430}");
        assert!(targets_overlap(&app, &lower));
    }

    #[test]
    fn does_not_match_a_different_executable_outside_the_installation_root() {
        let editor = target(
            r"C:\Program Files\Editor\editor.exe",
            r"C:\Program Files\Editor",
        );

        assert!(!is_instance_of(
            r"C:\Program Files\Other\updater.exe",
            &editor
        ));
    }

    #[test]
    fn matches_different_processes_inside_a_dedicated_installation_root() {
        let battle_net = target(
            r"D:\Games\Battle.net\Battle.net Launcher.exe",
            r"D:\Games\Battle.net",
        );

        assert!(is_instance_of(
            r"D:\Games\Battle.net\Battle.net.exe",
            &battle_net
        ));
        assert!(is_instance_of(
            r"D:\Games\Battle.net\Agent.exe",
            &battle_net
        ));
    }

    #[test]
    fn does_not_expand_a_shared_installation_root() {
        let launcher = target(r"C:\Program Files\Vendor\launcher.exe", r"C:\Program Files");

        assert!(!is_instance_of(
            r"C:\Program Files\Other\other.exe",
            &launcher
        ));
    }

    #[test]
    fn does_not_expand_a_two_level_installation_root() {
        let launcher = target(r"D:\Games\launcher.exe", r"D:\Games");

        assert!(!is_instance_of(r"D:\Games\Other\other.exe", &launcher));
    }

    #[test]
    fn does_not_expand_a_windows_subdirectory() {
        let command_prompt = target(r"C:\Windows\System32\cmd.exe", r"C:\Windows\System32");

        assert!(!is_instance_of(
            r"C:\Windows\System32\lsass.exe",
            &command_prompt
        ));
    }

    #[test]
    fn matches_a_packaged_application_across_an_update() {
        let chat = target(
            r"C:\Program Files\WindowsApps\OpenAI.Codex_26.730.8199.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe",
            r"C:\Program Files\WindowsApps\OpenAI.Codex_26.730.8199.0_x64__2p2nqsd0c76g0",
        );

        assert!(is_instance_of(
            r"C:\Program Files\WindowsApps\OpenAI.Codex_26.803.5235.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe",
            &chat
        ));
    }

    #[test]
    fn does_not_match_another_package_with_the_same_executable_name() {
        let chat = target(
            r"C:\Program Files\WindowsApps\OpenAI.Codex_26.730.8199.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe",
            r"C:\Program Files\WindowsApps\OpenAI.Codex_26.730.8199.0_x64__2p2nqsd0c76g0",
        );

        assert!(!is_instance_of(
            r"C:\Program Files\WindowsApps\Contoso.Clone_1.0.0.0_x64__abcdefghijklm\app\ChatGPT.exe",
            &chat
        ));
    }

    #[test]
    fn matches_a_launcher_stub_against_the_versioned_executable_it_starts() {
        let claude = target(
            r"C:\Users\Example\AppData\Local\AnthropicClaude\claude.exe",
            r"C:\Users\Example\AppData\Local\AnthropicClaude",
        );

        assert!(is_instance_of(
            r"C:\Users\Example\AppData\Local\AnthropicClaude\app-1.26832.0\claude.exe",
            &claude
        ));
    }

    #[test]
    fn never_reaches_a_same_named_executable_outside_the_install_tree() {
        let claude = target(
            r"C:\Users\Example\AppData\Local\AnthropicClaude\claude.exe",
            r"C:\Users\Example\AppData\Local\AnthropicClaude",
        );

        for outsider in [
            r"C:\Users\Example\AppData\Roaming\Claude\claude-code\2.1.222\claude.exe",
            r"C:\Users\Example\.local\bin\claude.exe",
            r"D:\Portable\claude.exe",
        ] {
            assert!(!is_instance_of(outsider, &claude), "{outsider}");
        }
    }

    #[test]
    fn a_shared_container_never_widens_the_match() {
        for container in [
            r"C:\Program Files",
            r"C:\Program Files (x86)",
            r"C:\Program Files\WindowsApps",
            r"C:\Users\Example\AppData\Local",
            r"C:\Users\Example\AppData\Roaming",
            r"C:\Users\Example\Downloads",
            r"C:\Windows",
            r"C:\",
        ] {
            let loose = target(&format!(r"{container}\tool.exe"), container);

            assert!(
                !is_instance_of(&format!(r"{container}\Vendor\tool.exe"), &loose),
                "{container}"
            );
        }
    }

    #[test]
    fn without_an_install_root_only_the_exact_executable_matches() {
        let bare = CloseTarget::new(PathBuf::from(r"C:\Apps\Tool\tool.exe"), None);

        assert!(is_instance_of(r"C:\Apps\Tool\tool.exe", &bare));
        assert!(!is_instance_of(r"C:\Apps\Tool\v2\tool.exe", &bare));
    }

    #[test]
    fn covers_the_scenario_that_closed_only_one_of_three_applications() {
        let chat = target(
            r"C:\Program Files\WindowsApps\OpenAI.Codex_26.730.8199.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe",
            r"C:\Program Files\WindowsApps\OpenAI.Codex_26.730.8199.0_x64__2p2nqsd0c76g0",
        );
        assert!(is_instance_of(
            r"C:\Program Files\WindowsApps\OpenAI.Codex_26.803.5235.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe",
            &chat
        ));

        let claude = target(
            r"C:\Users\Example\AppData\Local\AnthropicClaude\claude.exe",
            r"C:\Users\Example\AppData\Local\AnthropicClaude",
        );
        assert!(is_instance_of(
            r"C:\Users\Example\AppData\Local\AnthropicClaude\app-1.26832.0\claude.exe",
            &claude
        ));
        assert!(!is_instance_of(
            r"C:\Users\Example\AppData\Roaming\Claude\claude-code\2.1.222\claude.exe",
            &claude
        ));

        let amnezia = target(
            r"C:\Program Files\AmneziaVPN\AmneziaVPN.exe",
            r"C:\\Program Files\AmneziaVPN",
        );
        assert!(is_instance_of(
            r"C:\Program Files\AmneziaVPN\AmneziaVPN.exe",
            &amnezia
        ));
    }

    #[test]
    fn only_a_valid_package_version_is_removed_from_the_identity() {
        let path = r"c:\program files\windowsapps\openai.codex_26.803.5235.0_x64__publisher\app";
        assert_eq!(
            packaged_install_path(path).as_deref(),
            Some(r"c:\program files\windowsapps\openai.codex__x64__publisher\app")
        );
        assert!(packaged_install_path(r"c:\apps\product_1.2.3.4_x64__publisher").is_none());
        assert!(
            packaged_install_path(r"c:\program files\windowsapps\product_1.2_x64__publisher")
                .is_none()
        );
    }
}
