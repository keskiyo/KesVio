use std::fs::File;
use std::os::windows::io::{AsRawHandle, FromRawHandle};
use std::path::Path;
use windows::core::{BOOL, HSTRING};
use windows::Win32::Foundation::{GENERIC_WRITE, HANDLE, WIN32_ERROR};
use windows::Win32::Security::{
    EqualSid, GetKernelObjectSecurity, GetSecurityDescriptorOwner, GetTokenInformation,
    InitializeSecurityDescriptor, SetSecurityDescriptorOwner, TokenUser,
    OWNER_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR, PSID, SECURITY_ATTRIBUTES,
    SECURITY_DESCRIPTOR, TOKEN_USER,
};
use windows::Win32::Storage::FileSystem::{
    CreateFileW, CREATE_NEW, FILE_ATTRIBUTE_NORMAL, FILE_SHARE_MODE,
};

pub(crate) fn check(file: &File) -> std::io::Result<()> {
    let mut descriptor = [0u64; 128];
    let mut token = [0u64; 128];
    let mut needed = 0;
    let mut defaulted = BOOL::default();
    let mut owner = PSID::default();
    let security = PSECURITY_DESCRIPTOR(descriptor.as_mut_ptr().cast());
    let user = current_user(&mut token)?;
    // SAFETY: File owns the live handle. The process user borrows the token buffer.
    // Both aligned buffers stay alive through EqualSid. Windows fills the descriptors
    // and embedded SIDs before use, and every failed query returns before dereference.
    unsafe {
        GetKernelObjectSecurity(
            HANDLE(file.as_raw_handle()),
            OWNER_SECURITY_INFORMATION.0,
            Some(security),
            size_of_val(&descriptor) as u32,
            &mut needed,
        )?;
        GetSecurityDescriptorOwner(security, &mut owner, &mut defaulted)?;
        if owner.is_invalid() || EqualSid(owner, user.User.Sid).is_err() {
            return Err(std::io::ErrorKind::PermissionDenied.into());
        }
    }
    Ok(())
}

pub(crate) fn create_new(path: &Path) -> std::io::Result<File> {
    let path = HSTRING::from(path.as_os_str());
    if path.contains(&0) {
        return Err(std::io::ErrorKind::InvalidInput.into());
    }
    let mut buffer = [0u64; 128];
    let mut descriptor = SECURITY_DESCRIPTOR::default();
    let security = PSECURITY_DESCRIPTOR((&mut descriptor as *mut SECURITY_DESCRIPTOR).cast());
    let attributes = SECURITY_ATTRIBUTES {
        nLength: size_of::<SECURITY_ATTRIBUTES>() as u32,
        lpSecurityDescriptor: security.0,
        ..Default::default()
    };
    let user = current_user(&mut buffer)?;
    // SAFETY: The aligned user buffer, absolute descriptor and terminated path live
    // through CreateFileW. Only the owner is explicit, leaving ACL inheritance intact.
    // CREATE_NEW cannot modify existing files. File takes the sole successful handle.
    unsafe {
        InitializeSecurityDescriptor(security, 1)?;
        SetSecurityDescriptorOwner(security, Some(user.User.Sid), false)?;
        let handle = CreateFileW(
            &path,
            GENERIC_WRITE.0,
            FILE_SHARE_MODE(0),
            Some(&attributes),
            CREATE_NEW,
            FILE_ATTRIBUTE_NORMAL,
            None,
        )
        .map_err(|error| match WIN32_ERROR::from_error(&error) {
            Some(code) => std::io::Error::from_raw_os_error(code.0 as i32),
            None => error.into(),
        })?;
        Ok(File::from_raw_handle(handle.0))
    }
}

fn current_user(buffer: &mut [u64; 128]) -> std::io::Result<&TOKEN_USER> {
    let mut needed = 0;
    // SAFETY: The borrowed process token pseudo-handle is valid for this query.
    // The aligned buffer holds TOKEN_USER and its SID on success. The returned
    // reference borrows that buffer, which cannot move or be reused while borrowed.
    unsafe {
        GetTokenInformation(
            HANDLE((-4isize) as *mut _),
            TokenUser,
            Some(buffer.as_mut_ptr().cast()),
            size_of_val(buffer) as u32,
            &mut needed,
        )?;
        Ok(&*buffer.as_ptr().cast::<TOKEN_USER>())
    }
}

#[cfg(test)]
pub(crate) fn write_fixture(path: impl AsRef<Path>, data: impl AsRef<[u8]>) -> std::io::Result<()> {
    use std::io::Write;
    create_new(path.as_ref())?.write_all(data.as_ref())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_a_group_default_owner_instead_of_trusting_the_process_group() {
        use windows::Win32::Security::{TokenOwner, TOKEN_OWNER};
        let root = tempfile::tempdir().unwrap();
        let file = File::create_new(root.path().join("default.json")).unwrap();
        let mut token = [0u64; 128];
        let mut buffer = [0u64; 128];
        let mut needed = 0;
        let user = current_user(&mut token).unwrap();
        // SAFETY: Both aligned buffers live until the comparison. The borrowed token
        // pseudo-handle fills TOKEN_OWNER and its embedded SID before dereference.
        let personal = unsafe {
            GetTokenInformation(
                HANDLE((-4isize) as *mut _),
                TokenOwner,
                Some(buffer.as_mut_ptr().cast()),
                size_of_val(&buffer) as u32,
                &mut needed,
            )
            .unwrap();
            let default = &*buffer.as_ptr().cast::<TOKEN_OWNER>();
            EqualSid(default.Owner, user.User.Sid).is_ok()
        };
        if personal {
            check(&file).unwrap();
        } else {
            assert_eq!(
                check(&file).unwrap_err().kind(),
                std::io::ErrorKind::PermissionDenied
            );
        }
    }

    #[test]
    fn user_owned_migration_file_reopens_and_cannot_replace_existing_data() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("данные.json");
        write_fixture(&path, "original").unwrap();
        check(&File::open(&path).unwrap()).unwrap();
        assert_eq!(
            create_new(&path).unwrap_err().kind(),
            std::io::ErrorKind::AlreadyExists
        );
        assert_eq!(std::fs::read(path).unwrap(), b"original");
    }
}
