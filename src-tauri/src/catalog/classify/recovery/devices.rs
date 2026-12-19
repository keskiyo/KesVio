use super::terms::{FUNCTIONS, MODELS, SERVICE, VENDORS};
use crate::catalog::{AppCategory, AppInfo};
use std::path::Path;

fn words(value: &str) -> String {
    let tokens = value
        .split(|c: char| !c.is_alphanumeric())
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>();
    format!(" {} ", tokens.join(" ").to_lowercase())
}

fn contains(value: &str, terms: &[&str]) -> bool {
    terms.iter().any(|term| {
        value.match_indices(term).any(|(i, _)| {
            value.get(..i).is_some_and(|s| s.ends_with(' '))
                && value
                    .get(i + term.len()..)
                    .is_some_and(|s| s.starts_with(' '))
        })
    })
}

fn hardware(name: &str, publisher: &str, product: &str, description: &str) -> bool {
    if contains(
        name,
        &[
            "antivirus",
            "virus",
            "security",
            "ip scanner",
            "poster printer",
            "pdf printer",
            "print management",
            "network scanner",
            "антивирус",
        ],
    ) {
        return false;
    }
    let vendor = contains(name, VENDORS) || contains(publisher, VENDORS);
    let model = contains(name, MODELS) || contains(product, MODELS);
    let function = contains(name, FUNCTIONS) || contains(product, FUNCTIONS);
    let service = contains(name, SERVICE);
    let description_match = contains(
        description,
        &[
            "printer driver",
            "printer software",
            "scanner utility",
            "драйвер принтера",
            "программа сканирования",
        ],
    );
    let score = 35 * i32::from(vendor)
        + 45 * i32::from(model)
        + 40 * i32::from(function || service || description_match);
    score >= 75 && (vendor || model && function)
}

pub(super) fn resolve(app: &AppInfo) -> Option<(AppCategory, &'static str)> {
    use AppCategory::{Communication, Development, Media, System, Utilities};
    let name = words(&app.name);
    let publisher = words(app.publisher.as_deref().unwrap_or_default());
    let exe = Path::new(app.resolved_path.as_deref().unwrap_or(&app.path))
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_lowercase();
    let exact = match name.trim() {
        "толк" | "контур толк" if contains(&publisher, &["skb kontur", "скб контур"]) => {
            Some(Communication)
        }
        "flash2ptn" | "qemuboottester" if contains(&publisher, &["scherbakov"]) => Some(Utilities),
        "ffmpeg"
            if matches!(
                exe.as_str(),
                "ffmpeg.exe" | "ffmpeg-win64.exe" | "ffmpeg-win32.exe"
            ) =>
        {
            Some(Media)
        }
        "powershell" | "windows powershell"
            if matches!(exe.as_str(), "pwsh.exe" | "powershell.exe")
                && contains(&publisher, &["microsoft"]) =>
        {
            Some(System)
        }
        "tectonic"
            if exe == "tectonic.exe"
                && app
                    .description
                    .as_deref()
                    .is_some_and(|d| contains(&words(d), &["tex", "latex"])) =>
        {
            Some(Development)
        }
        "driver package installer dpinst" | "установщик пакетов драйверов dpinst"
            if contains(&publisher, &["microsoft"]) =>
        {
            Some(Utilities)
        }
        "hp smart"
        | "hp print and scan doctor"
        | "epson event manager"
        | "canon ij network tool"
        | "brother utilities"
        | "samsung magician"
        | "wd dashboard"
        | "kingston ssd manager"
        | "logitech g hub"
        | "razer synapse"
        | "corsair icue"
        | "asus armoury crate"
        | "msi center"
        | "gigabyte control center"
        | "apc powerchute"
        | "cyberpower powerpanel"
        | "hwinfo64"
        | "gpu z"
        | "cpu z"
        | "aida64 extreme"
        | "aida64 business"
        | "aida64 engineer"
        | "crystaldiskinfo"
        | "crystaldiskmark" => Some(Utilities),
        _ => None,
    };
    if let Some(category) = exact {
        return Some((category, "rule=known-product"));
    }
    let product = words(app.product_name.as_deref().unwrap_or_default());
    let description = words(app.description.as_deref().unwrap_or_default());
    if hardware(&name, &publisher, &product, &description) {
        return Some((Utilities, "rule=device-utility"));
    }
    contains(
        &name,
        &[
            "printer utility",
            "printer driver",
            "scanner utility",
            "утилита принтера",
            "драйвер принтера",
        ],
    )
    .then_some((AppCategory::Other, "rule=possible-device"))
}
