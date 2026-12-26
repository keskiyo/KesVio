use std::path::PathBuf;
use winreg::{enums::HKEY_CURRENT_USER, RegKey};

pub(crate) fn install_root() -> Option<PathBuf> {
    try_install_root().ok().flatten()
}

pub(crate) fn try_install_root() -> std::io::Result<Option<PathBuf>> {
    let steam = match RegKey::predef(HKEY_CURRENT_USER).open_subkey(r"Software\Valve\Steam") {
        Ok(key) => key,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error),
    };
    match steam.get_value::<String, _>("SteamPath") {
        Ok(path) => Ok(Some(PathBuf::from(path.replace('/', r"\")))),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}
