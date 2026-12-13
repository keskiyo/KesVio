use crate::catalog::hydration::AppHydrationPatch;
use crate::catalog::AppInfo;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(default, rename_all = "camelCase")]
pub(crate) struct LearnedAppMetadata {
    target: String,
    description: Option<String>,
    version: Option<String>,
    publisher: Option<String>,
    product_name: Option<String>,
    original_filename: Option<String>,
    install_location: Option<String>,
}

fn target(app: &AppInfo) -> &str {
    app.resolved_path.as_deref().unwrap_or(&app.path)
}

impl LearnedAppMetadata {
    pub(crate) fn from_patch(app: &AppInfo, patch: AppHydrationPatch) -> Option<Self> {
        Self {
            target: target(app).into(),
            description: patch.description,
            version: patch.version,
            publisher: patch.publisher,
            product_name: patch.product_name,
            original_filename: patch.original_filename,
            install_location: patch.install_location,
        }
        .for_source(app)
    }

    pub(crate) fn carry(app: &AppInfo, earlier: &AppInfo, learned: Option<&Self>) -> Option<Self> {
        if earlier.path != app.path || target(earlier) != target(app) {
            return None;
        }
        let learned = learned.filter(|value| value.matches(earlier));
        let mut previous = Self {
            target: target(app).into(),
            description: earlier.description.clone(),
            version: earlier.version.clone(),
            publisher: earlier.publisher.clone(),
            product_name: earlier.product_name.clone(),
            original_filename: earlier.original_filename.clone(),
            install_location: earlier.install_location.clone(),
        };
        if let Some(learned) = learned {
            fill_fields(&mut previous, learned);
        }
        previous.for_source(app)
    }

    pub(super) fn matches(&self, app: &AppInfo) -> bool {
        self.target == target(app)
    }

    fn for_source(mut self, app: &AppInfo) -> Option<Self> {
        let mut has_metadata = false;
        for (learned, reported) in [
            (&mut self.description, &app.description),
            (&mut self.version, &app.version),
            (&mut self.publisher, &app.publisher),
            (&mut self.product_name, &app.product_name),
            (&mut self.original_filename, &app.original_filename),
            (&mut self.install_location, &app.install_location),
        ] {
            if reported.is_some()
                || learned
                    .as_deref()
                    .is_some_and(|value| value.trim().is_empty())
            {
                *learned = None;
            }
            has_metadata |= learned.is_some();
        }
        has_metadata.then_some(self)
    }

    pub(super) fn apply(&self, app: &mut AppInfo) {
        if !self.matches(app) {
            return;
        }
        for (field, learned) in [
            (&mut app.description, &self.description),
            (&mut app.version, &self.version),
            (&mut app.publisher, &self.publisher),
            (&mut app.product_name, &self.product_name),
            (&mut app.original_filename, &self.original_filename),
            (&mut app.install_location, &self.install_location),
        ] {
            if field.is_none() {
                *field = learned.clone();
            }
        }
    }
}

fn fill_fields(target: &mut LearnedAppMetadata, extra: &LearnedAppMetadata) {
    for (field, learned) in [
        (&mut target.description, &extra.description),
        (&mut target.version, &extra.version),
        (&mut target.publisher, &extra.publisher),
        (&mut target.product_name, &extra.product_name),
        (&mut target.original_filename, &extra.original_filename),
        (&mut target.install_location, &extra.install_location),
    ] {
        if field.is_none() {
            *field = learned.clone();
        }
    }
}
