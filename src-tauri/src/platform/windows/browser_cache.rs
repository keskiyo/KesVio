use std::sync::mpsc::SyncSender;
use tauri::webview::PlatformWebview;
use webview2_com::ClearBrowsingDataCompletedHandler;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Profile2, ICoreWebView2_13, COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE,
};
use windows::core::Interface;

pub(crate) fn clear(view: &PlatformWebview, result: SyncSender<bool>) -> windows::core::Result<()> {
    let handler = ClearBrowsingDataCompletedHandler::create(Box::new(move |status| {
        let _ = result.try_send(status.is_ok());
        Ok(())
    }));
    // SAFETY: with_webview supplies the live controller on its owning thread.
    // COM references are owned through the call and WebView2 retains the callback.
    // The callback owns only a channel sender. No browser object crosses threads.
    unsafe {
        let browser: ICoreWebView2_13 = view.controller().CoreWebView2()?.cast()?;
        let profile: ICoreWebView2Profile2 = browser.Profile()?.cast()?;
        profile.ClearBrowsingData(COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE, &handler)
    }
}
