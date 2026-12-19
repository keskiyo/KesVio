use std::fs::File;
use std::os::windows::io::AsRawHandle;
use windows::core::BOOL;
use windows::Win32::Foundation::HANDLE;
use windows::Win32::Security::{
    EqualSid, GetKernelObjectSecurity, GetSecurityDescriptorOwner, GetTokenInformation, TokenUser,
    OWNER_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR, PSID, TOKEN_USER,
};

pub(crate) fn check(file: &File) -> std::io::Result<()> {
    let mut descriptor = [0u64; 128];
    let mut token = [0u64; 128];
    let mut needed = 0;
    let mut defaulted = BOOL::default();
    let mut owner = PSID::default();
    let security = PSECURITY_DESCRIPTOR(descriptor.as_mut_ptr().cast());
    // SAFETY: File owns the live handle. The process token pseudo-handle (-4) is borrowed.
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
        GetTokenInformation(
            HANDLE((-4isize) as *mut _),
            TokenUser,
            Some(token.as_mut_ptr().cast()),
            size_of_val(&token) as u32,
            &mut needed,
        )?;
        if owner.is_invalid() {
            return Err(std::io::ErrorKind::PermissionDenied.into());
        }
        let user = &*token.as_ptr().cast::<TOKEN_USER>();
        EqualSid(owner, user.User.Sid)?;
    }
    Ok(())
}
