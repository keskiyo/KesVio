use super::*;
use crate::app_state::cached_app;
use crate::catalog::{VisibilityClass, VisibilityReason};
use AppCategory::{Communication, Other, Productivity, Utilities};

#[test]
fn quality_matrix() {
    let mut pending = cached_app("Printer Utility", r"C:\Tools\tool.exe");
    classify_unresolved(std::slice::from_mut(&mut pending));
    assert_eq!(pending.category, Other);
    assert_eq!(pending.category_reasons, ["rule=possible-device"]);
    let mut ffmpeg = cached_app("ffmpeg", r"C:\Tools\ffmpeg-win64.exe");
    classify_unresolved(std::slice::from_mut(&mut ffmpeg));
    assert_eq!(ffmpeg.category, AppCategory::Media);
    for (name, publisher, expected) in [
        ("HP MFP Scan", "HP Inc.", Utilities),
        ("HP LaserJet Pro MFP M428fdw", "HP Inc.", Utilities),
        (
            "Мастер удаления программного обеспечения принтера HP LaserJet",
            "",
            Utilities,
        ),
        ("Утилита сканера", "Canon Inc.", Utilities),
        ("Status Monitor", "Brother Industries, Ltd.", Utilities),
        ("Epson Scan 2", "", Utilities),
        (
            "Driver Package Installer (DPInst)",
            "Microsoft Corporation",
            Utilities,
        ),
        ("QemuBootTester", "Oleg N. Scherbakov", Utilities),
        ("Flash2Ptn", "Oleg N. Scherbakov", Utilities),
        ("Толк", "SKB Kontur", Communication),
        ("Толк", "Unknown", Other),
        ("Virus Scanner", "HP Inc.", Other),
        ("Easy Poster Printer", "GDSoftware", Other),
        ("Print Management", "Microsoft Corporation", Other),
        ("Driver", "HP Inc.", Other),
        ("Scan", "Unknown", Other),
        ("Status Monitor", "Unknown", Other),
        ("Setup", "FinalWire", Other),
        ("HP Scan", "", Utilities),
        ("Canon IJ Printer Assistant Tool", "Canon Inc.", Utilities),
        ("Brother ControlCenter4", "", Utilities),
        ("Kyocera Print Center", "", Utilities),
        ("Pantum M6500 Printer", "", Utilities),
        ("Ricoh Printer Utility", "", Utilities),
        ("Xerox Print and Scan Experience", "", Utilities),
    ] {
        let mut app = cached_app(name, r"C:\Example\app.exe");
        app.publisher = Some(publisher.into());
        if expected != Other {
            app.category = crate::catalog::classify::classify_app(
                &app,
                &crate::catalog::machine::Associations::empty(),
            );
        }
        classify_unresolved(std::slice::from_mut(&mut app));
        assert_eq!(app.category, expected, "{name}, {publisher}");
    }
}

#[test]
fn confirmed_products_and_unknown_wrappers_stay_separate() {
    let mut records = vec![
        cached_app("HP Scan", r"C:\HP\scan.exe"),
        cached_app("Printer Utility", r"C:\Canon\utility.exe"),
        cached_app("Driver Manager", r"C:\Epson\manager.exe"),
        cached_app("Printer", r"C:\Temp\print.exe"),
        cached_app("Unknown Setup", r"C:\Tools\setup.exe"),
    ];
    records[1].publisher = Some("Canon Inc.".into());
    records[2].publisher = Some("Seiko Epson".into());
    records[2].description = Some("Printer driver configuration".into());
    records[3].publisher = Some("ShopHub Inc.".into());
    records[4].product_name = Some("7-Zip SFX".into());
    classify_unresolved(&mut records);
    assert_eq!(
        records.iter().map(|app| app.category).collect::<Vec<_>>(),
        [Utilities, Utilities, Utilities, Other, Other]
    );
}

#[test]
fn preserves_existing_categories_and_rejects_packaging_evidence() {
    let mut app = cached_app("HP Scan", r"C:\HP\scan.exe");
    app.category = Productivity;
    let mut wrapper = cached_app("Unknown", r"C:\HP\setup.exe");
    wrapper.category = Other;
    wrapper.product_name = Some("7-Zip SFX".into());
    wrapper.original_filename = Some("7ZSfxMod_x86.exe".into());
    let mut apps = [app.clone(), wrapper.clone()];
    classify_unresolved(&mut apps);
    assert_eq!(apps, [app, wrapper]);
}

#[test]
fn component_requires_one_unambiguous_product() {
    let mut owner = cached_app("Desk Suite", r"C:\Tools\Desk\desk.exe");
    owner.category = Utilities;
    owner.product_name = Some("Desk Suite".into());
    owner.publisher = Some("Example Corp".into());
    owner.visibility_class = VisibilityClass::Primary;
    let mut child = owner.clone();
    child.path = r"C:\Tools\Desk\helper.exe".into();
    child.category = Other;
    child.visibility_class = VisibilityClass::Auxiliary;
    child.visibility_reasons = vec![VisibilityReason::ProductComponent];
    let mut apps = [child.clone(), owner.clone()];
    classify_unresolved(&mut apps);
    assert_eq!(apps[0].category, Utilities);
    let mut conflict = owner.clone();
    conflict.category = Productivity;
    let mut apps = [child.clone(), owner.clone(), conflict];
    classify_unresolved(&mut apps);
    assert_eq!(apps[0].category, Other);
    child.publisher = Some("Different".into());
    let mut apps = [child, owner];
    classify_unresolved(&mut apps);
    assert_eq!(apps[0].category, Other);
}
