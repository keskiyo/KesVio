use super::capture::{capture_identity, CapturedIdentity};
use super::identity::ordinal_path_eq;
use windows::Win32::Foundation::{
    CloseHandle, ERROR_NO_MORE_FILES, FILETIME, HANDLE, WAIT_OBJECT_0, WAIT_TIMEOUT,
};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Threading::{
    GetCurrentProcessId, GetProcessTimes, IsProcessCritical, OpenProcess,
    QueryFullProcessImageNameW, TerminateProcess, WaitForSingleObject, PROCESS_ACCESS_RIGHTS,
    PROCESS_NAME_FORMAT, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE,
};

struct OwnedHandle(HANDLE);

const MAX_PROCESS_IMAGES: usize = 4096;

impl Drop for OwnedHandle {
    fn drop(&mut self) {
        // SAFETY: the only two constructors are `open_process` and the snapshot below, and both
        // return `None`/return early unless the Win32 call succeeded — so the handle is one this
        // process owns and has not closed. The field is private and never copied out, `Drop` runs
        // once, and no other code path closes it, so this is the single `CloseHandle` for it.
        let _ = unsafe { CloseHandle(self.0) };
    }
}

fn open_process(access: PROCESS_ACCESS_RIGHTS, pid: u32) -> Option<OwnedHandle> {
    // SAFETY: `OpenProcess` takes only plain values — no pointers, no buffers — and reports
    // failure (access denied, exited process, protected process) through the `Result`, which is
    // mapped to `None` rather than unwrapped. Ownership of a successful handle transfers to us and
    // is released by `OwnedHandle::drop`.
    unsafe { OpenProcess(access, false, pid) }
        .ok()
        .map(OwnedHandle)
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum ProcessStatus {
    Running,
    Gone,
    Unknown,
}

pub(super) struct ObservedProcess {
    pub(super) pid: u32,
    pub(super) image: String,
    created: u64,
    handle: OwnedHandle,
}

enum Observation {
    Verified(ObservedProcess),
    UnverifiableImage(String),
    Unassociated,
}

pub(super) struct ImageSnapshot {
    pub(super) processes: Vec<ObservedProcess>,
    pub(super) unverifiable_images: Vec<String>,
}

impl ObservedProcess {
    fn observe(pid: u32) -> Observation {
        match capture_identity(
            open_process(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE, pid),
            image_path_from,
            creation_time,
        ) {
            CapturedIdentity::Verified {
                handle,
                image,
                created,
            } => {
                let process = Self {
                    pid,
                    image,
                    created,
                    handle,
                };
                retain_observation(process, |process| process.status())
                    .map_or(Observation::Unassociated, Observation::Verified)
            }
            CapturedIdentity::Unverifiable { handle, image } => {
                if process_status(&handle) == ProcessStatus::Gone {
                    Observation::Unassociated
                } else {
                    Observation::UnverifiableImage(image)
                }
            }
            CapturedIdentity::Unassociated => Observation::Unassociated,
        }
    }

    pub(super) fn status(&self) -> ProcessStatus {
        process_status(&self.handle)
    }

    pub(super) fn terminate(&self) -> bool {
        let Some(handle) = open_process(
            PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE,
            self.pid,
        ) else {
            return false;
        };
        if !same_instance(
            self.created,
            &self.image,
            creation_time(&handle),
            image_path_from(&handle).as_deref(),
        ) || !can_close(&handle)
        {
            return false;
        }
        // SAFETY: this live owned handle has PROCESS_TERMINATE and both creation time
        // and image were checked on the same handle. It can only name that process object.
        unsafe { TerminateProcess(handle.0, 1) }.is_ok()
    }
}

fn process_status(handle: &OwnedHandle) -> ProcessStatus {
    // SAFETY: this handle was opened with PROCESS_SYNCHRONIZE and remains owned
    // for the original process object. A zero timeout never waits.
    match unsafe { WaitForSingleObject(handle.0, 0) } {
        WAIT_OBJECT_0 => ProcessStatus::Gone,
        WAIT_TIMEOUT if can_close(handle) => ProcessStatus::Running,
        _ => ProcessStatus::Unknown,
    }
}

fn retain_observation<T>(process: T, status: impl FnOnce(&T) -> ProcessStatus) -> Option<T> {
    (status(&process) != ProcessStatus::Gone).then_some(process)
}

fn snapshot_complete(image_count: usize, end_code: windows::core::HRESULT) -> bool {
    image_count < MAX_PROCESS_IMAGES && end_code == ERROR_NO_MORE_FILES.to_hresult()
}

fn same_instance(
    created: u64,
    image: &str,
    observed_created: Option<u64>,
    observed_image: Option<&str>,
) -> bool {
    observed_created == Some(created)
        && observed_image.is_some_and(|candidate| ordinal_path_eq(candidate, image))
}

fn creation_time(handle: &OwnedHandle) -> Option<u64> {
    let (mut created, mut exited, mut kernel, mut user) = (
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
        FILETIME::default(),
    );
    // SAFETY: the four outputs are distinct live initialized FILETIME values and the
    // owned query handle is valid for this call. Failure leaves no usable timestamp.
    unsafe { GetProcessTimes(handle.0, &mut created, &mut exited, &mut kernel, &mut user) }.ok()?;
    Some((u64::from(created.dwHighDateTime) << 32) | u64::from(created.dwLowDateTime))
}

fn can_close(handle: &OwnedHandle) -> bool {
    let mut critical = windows::core::BOOL(0);
    // SAFETY: the query handle is owned for the duration of this call; critical is a
    // live initialized BOOL and is accessed only after a successful query.
    unsafe { IsProcessCritical(handle.0, &mut critical) }.is_ok() && !critical.as_bool()
}

fn image_path_from(handle: &OwnedHandle) -> Option<String> {
    let mut buffer = [0u16; 32768];
    let mut length = buffer.len() as u32;
    // SAFETY: `buffer` is a live, fully initialized array owned by this frame, and `length` is
    // initialized to its element count — the contract `QueryFullProcessImageNameW` requires — and
    // is rewritten by the call with the number of characters actually written, which is what the
    // slice below is cut to. The handle is borrowed from a live `OwnedHandle`, so it stays open
    // for the whole call. Failure (the process exited between enumeration and this call) is
    // reported through the `Result` and turned into `None`.
    let written = unsafe {
        QueryFullProcessImageNameW(
            handle.0,
            PROCESS_NAME_FORMAT(0),
            windows::core::PWSTR(buffer.as_mut_ptr()),
            &mut length,
        )
    }
    .ok()
    .map(|()| length as usize)?;
    buffer.get(..written).map(String::from_utf16_lossy)
}

pub(super) fn running_images() -> Option<ImageSnapshot> {
    // SAFETY: `GetCurrentProcessId` takes no arguments and cannot fail.
    let own_pid = unsafe { GetCurrentProcessId() };
    // SAFETY: `CreateToolhelp32Snapshot` takes only plain values and reports failure through the
    // `Result`. A successful handle is owned by us and released by `OwnedHandle::drop`, including
    // on every early return below.
    let Ok(snapshot) = (unsafe { CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) }) else {
        return None;
    };
    let snapshot = OwnedHandle(snapshot);
    let mut entry = PROCESSENTRY32W {
        dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    // SAFETY: `entry` is a live, fully initialized local whose `dwSize` states its own size, and
    // the snapshot handle is borrowed from a live `OwnedHandle`. Both calls only write into
    // `entry`; the end of the list is reported through the `Result` and ends the loop.
    if unsafe { Process32FirstW(snapshot.0, &mut entry) }.is_err() {
        return None;
    }
    let mut processes = Vec::new();
    let mut unverifiable_images = Vec::new();
    loop {
        let pid = entry.th32ProcessID;
        if pid != 0 && pid != own_pid {
            match ObservedProcess::observe(pid) {
                Observation::Verified(process) => processes.push(process),
                Observation::UnverifiableImage(image) => unverifiable_images.push(image),
                Observation::Unassociated => {}
            }
            if processes.len() + unverifiable_images.len() == MAX_PROCESS_IMAGES {
                return None;
            }
        }
        // SAFETY: same invariants as `Process32FirstW` above; `entry` stays live for the loop.
        if let Err(error) = unsafe { Process32NextW(snapshot.0, &mut entry) } {
            if !snapshot_complete(processes.len() + unverifiable_images.len(), error.code()) {
                return None;
            }
            break;
        }
    }
    Some(ImageSnapshot {
        processes,
        unverifiable_images,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_unknown_remains_observed_but_gone_does_not() {
        assert_eq!(retain_observation(7, |_| ProcessStatus::Unknown), Some(7));
        assert_eq!(retain_observation(7, |_| ProcessStatus::Running), Some(7));
        assert_eq!(retain_observation(7, |_| ProcessStatus::Gone), None);
    }

    #[test]
    fn only_a_complete_snapshot_can_claim_absence() {
        let eof = ERROR_NO_MORE_FILES.to_hresult();
        assert!(snapshot_complete(0, eof));
        assert!(snapshot_complete(MAX_PROCESS_IMAGES - 1, eof));
        assert!(!snapshot_complete(MAX_PROCESS_IMAGES, eof));
        assert!(!snapshot_complete(
            0,
            windows::Win32::Foundation::ERROR_ACCESS_DENIED.to_hresult()
        ));
    }

    #[test]
    fn never_lists_the_current_process() {
        // SAFETY: GetCurrentProcessId takes no arguments and cannot fail.
        let own_pid = unsafe { GetCurrentProcessId() };
        let running = running_images().unwrap();
        assert!(running
            .processes
            .iter()
            .all(|process| process.pid != own_pid));
    }

    #[test]
    fn reports_failure_for_a_pid_that_cannot_be_opened() {
        assert!(matches!(
            ObservedProcess::observe(u32::MAX),
            Observation::Unassociated
        ));
    }

    #[test]
    fn same_instance_uses_ordinal_identity_without_expansion() {
        assert!(same_instance(
            1,
            "C:\\Apps\\\u{0411}.exe",
            Some(1),
            Some("C:\\Apps\\\u{0431}.EXE")
        ));
        assert!(!same_instance(
            1,
            "C:\\Apps\\Stra\u{00df}e.exe",
            Some(1),
            Some("C:\\Apps\\Strasse.exe")
        ));
    }

    #[test]
    fn same_pid_and_image_do_not_make_a_reused_instance_identical() {
        assert!(!same_instance(
            1,
            r"C:\Tool\app.exe",
            Some(2),
            Some(r"C:\Tool\app.exe")
        ));
        assert!(!same_instance(
            1,
            r"C:\Tool\app.exe",
            None,
            Some(r"C:\Tool\app.exe")
        ));
        assert!(!same_instance(1, r"C:\Tool\app.exe", Some(1), None));
        assert!(!same_instance(
            1,
            r"C:\Tool\app.exe",
            Some(1),
            Some(r"C:\Other\app.exe")
        ));
        assert!(same_instance(
            1,
            r"C:\Tool\app.exe",
            Some(1),
            Some(r"c:\TOOL\APP.EXE")
        ));
    }
}
