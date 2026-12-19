use crate::catalog::{
    place::normalized_path, tree, AppCategory, AppInfo, ArtifactKind, VisibilityClass,
    VisibilityReason,
};
use std::collections::HashMap;
use std::path::Path;

fn component(app: &AppInfo) -> bool {
    app.category == AppCategory::Other
        && app.artifact_kind == ArtifactKind::Application
        && app.visibility_class == VisibilityClass::Auxiliary
        && app
            .visibility_reasons
            .contains(&VisibilityReason::ProductComponent)
}

fn key(app: &AppInfo) -> Option<(String, String, String)> {
    let publisher = tree::publisher_of(app)?;
    let product = app.product_name.as_deref()?.trim().to_lowercase();
    if product.len() < 4
        || product == publisher
        || [
            "7-zip sfx",
            "installshield",
            "setup",
            "installer",
            "microsoft windows",
            "microsoft® windows® operating system",
        ]
        .contains(&product.as_str())
    {
        return None;
    }
    let folder = Path::new(tree::executable_path(app)?).parent()?;
    if !folder.is_absolute() || folder.components().count() < 4 {
        return None;
    }
    Some((normalized_path(folder.to_str()?), publisher, product))
}

pub(super) fn inherit(apps: &mut [AppInfo]) {
    if !apps.iter().any(component) {
        return;
    }
    let mut owners = HashMap::new();
    for app in apps.iter().filter(|app| {
        app.visibility_class == VisibilityClass::Primary
            && app.artifact_kind == ArtifactKind::Application
    }) {
        if let Some(key) = key(app) {
            owners
                .entry(key)
                .and_modify(|category| {
                    if *category != app.category {
                        *category = AppCategory::Other;
                    }
                })
                .or_insert(app.category);
        }
    }
    for app in apps.iter_mut().filter(|app| component(app)) {
        if let Some(&category) = key(app).as_ref().and_then(|key| owners.get(key)) {
            if category != AppCategory::Other {
                app.category = category;
                app.category_reasons = vec!["rule=product-component".into()];
            }
        }
    }
}
