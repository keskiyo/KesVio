use windows::core::w;
use windows::Win32::UI::WindowsAndMessaging::{
    MessageBoxW, IDRETRY, MB_ICONWARNING, MB_RETRYCANCEL,
};

pub(crate) fn retry() -> bool {
    // SAFETY: Both strings are static terminated UTF-16 literals. No window handle is borrowed.
    unsafe {
        MessageBoxW(
            None,
            w!("KesVio could not safely prepare your catalog and settings. Check disk space, folder permissions and open files. Retry or cancel to close KesVio without starting a new catalog."),
            w!("KesVio"),
            MB_RETRYCANCEL | MB_ICONWARNING,
        ) == IDRETRY
    }
}

fn confirm(message: windows::core::PCWSTR) -> std::io::Result<bool> {
    use windows::Win32::UI::WindowsAndMessaging::{IDNO, IDYES, MB_YESNOCANCEL};
    // SAFETY: Callers supply static terminated UTF-16 literals and no parent window.
    let answer = unsafe {
        MessageBoxW(
            None,
            message,
            w!("KesVio - Restore local data"),
            MB_YESNOCANCEL | MB_ICONWARNING,
        )
    };
    match answer {
        IDYES => Ok(true),
        IDNO => Ok(false),
        _ => Err(std::io::ErrorKind::Interrupted.into()),
    }
}

pub(crate) fn choose_beside() -> std::io::Result<bool> {
    confirm(w!("Two different catalogs were found. Yes: use the copy beside KesVio.exe. No: use your Windows Roaming copy. Cancel: close without changes. Both originals will be kept."))
}

pub(crate) fn restore(roaming: bool) -> std::io::Result<bool> {
    let restore = confirm(if roaming {
        w!("Restore your previous catalog and settings from Windows Roaming? Yes: copy them to your local profile. No: use a new catalog. Cancel: close without changes. The original files will be kept.")
    } else {
        w!("Restore the previous catalog and settings beside KesVio.exe? Yes: copy them to your local profile. No: use a new catalog. Cancel: close without changes. The original files will be kept.")
    })?;
    if !restore && !confirm(w!("Start with a new catalog? Previous scan folders and settings will not be imported. Original files stay in place."))? {
        return Err(std::io::ErrorKind::Interrupted.into());
    }
    Ok(restore)
}

pub(crate) fn keep_current() -> std::io::Result<bool> {
    confirm(w!("A previous version's catalog has changed. Continue with the current local catalog? No or Cancel closes KesVio without replacing either copy."))
}

pub(crate) fn updating() -> bool {
    let key = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
        .open_subkey(r"Software\keskiyo\KesVio");
    let Ok(value) = key.and_then(|key| key.get_value::<String, _>("StorageUpgrade")) else {
        return false;
    };
    std::env::current_exe().is_ok_and(|exe| exe.parent() == Some(std::path::Path::new(&value)))
}
