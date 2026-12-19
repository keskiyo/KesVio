use crate::catalog::{AppCategory, AppInfo};
mod components;
mod devices;
mod terms;
#[cfg(test)]
mod tests;

pub(in crate::catalog) fn classify_unresolved(apps: &mut [AppInfo]) {
    for app in apps
        .iter_mut()
        .filter(|app| app.category == AppCategory::Other)
    {
        if let Some((category, reason)) = devices::resolve(app) {
            app.category = category;
            app.category_reasons = vec![reason.to_owned()];
        }
    }
    components::inherit(apps);
}
