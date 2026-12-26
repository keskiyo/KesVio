pub(super) enum CapturedIdentity<H> {
    Verified {
        handle: H,
        image: String,
        created: u64,
    },
    Unverifiable {
        handle: H,
        image: String,
    },
    Unassociated,
}

pub(super) fn capture_identity<H>(
    handle: Option<H>,
    image: impl FnOnce(&H) -> Option<String>,
    created: impl FnOnce(&H) -> Option<u64>,
) -> CapturedIdentity<H> {
    let Some(handle) = handle else {
        return CapturedIdentity::Unassociated;
    };
    let Some(image) = image(&handle) else {
        return CapturedIdentity::Unassociated;
    };
    let Some(created) = created(&handle) else {
        return CapturedIdentity::Unverifiable { handle, image };
    };
    CapturedIdentity::Verified {
        handle,
        image,
        created,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn failed_open_and_image_queries_provide_no_association() {
        assert!(matches!(
            capture_identity(None::<u32>, |_| unreachable!(), |_| unreachable!()),
            CapturedIdentity::Unassociated
        ));
        assert!(matches!(
            capture_identity(Some(7), |_| None, |_| unreachable!()),
            CapturedIdentity::Unassociated
        ));
    }

    #[test]
    fn a_full_image_without_creation_time_is_report_only() {
        let captured = capture_identity(Some(7), |_| Some(r"C:\Apps\Tool.exe".into()), |_| None);
        assert!(
            matches!(captured, CapturedIdentity::Unverifiable { handle: 7, image }
            if image == r"C:\Apps\Tool.exe")
        );
    }

    #[test]
    fn successful_capture_preserves_handle_and_identity() {
        let captured =
            capture_identity(Some(7), |_| Some(r"C:\Apps\Tool.exe".into()), |_| Some(123));
        assert!(
            matches!(captured, CapturedIdentity::Verified { handle: 7, image, created: 123 }
            if image == r"C:\Apps\Tool.exe")
        );
    }
}
