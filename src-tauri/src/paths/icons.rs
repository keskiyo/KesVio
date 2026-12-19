use super::migration::{directory, open_source};
use std::fs::{self, File};
use std::io::{self, Read};
use std::path::Path;

const MAX_BYTES: u64 = 4 * 1024 * 1024;

fn valid(name: &str) -> bool {
    name.strip_suffix(".png")
        .and_then(|stem| stem.split_once('-'))
        .is_some_and(|(key, hash)| {
            [key, hash]
                .iter()
                .all(|part| part.len() == 64 && part.bytes().all(|b| b.is_ascii_hexdigit()))
        })
}

pub(super) fn preserve(previous: &Path, stage: &Path) {
    let icons = previous.join("icons");
    if !matches!(directory(&icons), Ok(true)) {
        return;
    }
    let Ok(items) = fs::read_dir(icons) else {
        return;
    };
    let target = stage.join("icons");
    let mut budget = 128 * 1024 * 1024u64;
    for item in items.take(4096).flatten() {
        let name = item.file_name();
        if !name.to_str().is_some_and(valid) {
            continue;
        }
        let Ok(file) = open_source(&item.path()) else {
            continue;
        };
        let Ok(meta) = file.metadata() else {
            continue;
        };
        let size = meta.len();
        if size == 0 || size > MAX_BYTES || size > budget {
            continue;
        }
        budget -= size;
        if fs::create_dir_all(&target).is_err() {
            return;
        }
        let path = target.join(name);
        let Ok(mut output) = File::create_new(&path) else {
            continue;
        };
        if !matches!(io::copy(&mut file.take(size), &mut output),Ok(count) if count==size) {
            drop(output);
            let _ = fs::remove_file(path);
        }
    }
}
