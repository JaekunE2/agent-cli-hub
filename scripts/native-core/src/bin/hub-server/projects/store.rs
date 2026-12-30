use super::*;
use std::{fs, io::{self, Read}, path::Path, sync::{Arc, Mutex}, time::SystemTime};

type Rows = Arc<Vec<V>>;
static CACHE: Mutex<Option<(SystemTime, u64, Rows)>> = Mutex::new(None);
const MAX: u64 = 64 * 1024 * 1024;

fn stamp(path: &Path) -> Option<(SystemTime, u64)> {
    let m = path.symlink_metadata().ok()?;
    #[cfg(windows)] {
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes() & 0x400 != 0 { return None; }
    }
    if !m.is_file() || m.len() > MAX { return None; }
    Some((m.modified().ok()?, m.len()))
}

pub(crate) fn read() -> Option<Rows> {
    let path = Path::new("data/projects.json");
    let mut cache = CACHE.lock().ok()?;
    if !crate::settings::check(path.parent()?, true).ok()? ||
        matches!(path.symlink_metadata(), Err(e) if e.kind()==io::ErrorKind::NotFound) {
        *cache = None;
        return Some(Arc::new(Vec::new()));
    }
    let (mut time, mut size) = stamp(path)?;
    if let Some((old, len, rows)) = &*cache {
        if (*old, *len) == (time, size) { return Some(rows.clone()); }
    }
    let mut data = Vec::new();
    for retry in 0..3 {
        data.clear();
        let read = fs::File::open(path).ok()?.take(MAX + 1).read_to_end(&mut data).ok()? as u64;
        let after = stamp(path)?;
        if after == (time, size) {
            if read != size { return None; }
            break;
        }
        // A card reservation or usage update atomically replaced the file mid-read.
        if retry == 2 { return None; }
        (time, size) = after;
    }
    let raw: V = serde_json::from_slice(data.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&data)).ok()?;
    let rows = Arc::new(decode(&raw)?);
    *cache = Some((time, size, rows.clone()));
    Some(rows)
}

pub(super) fn invalidate() {
    if let Ok(mut cache) = CACHE.lock() { *cache = None; }
    crate::history::policy::invalidate("data/projects.json");
}

pub(super) fn decode(raw: &V) -> Option<Vec<V>> {
    let input = raw.as_array().or_else(|| raw["projects"].as_array())?;
    let mut safe = portable::clean(raw, 0).ok()?;
    let mut rows = safe["projects"].take();
    let hidden = links::hidden(&raw["hidden"])?;
    for (row, source) in rows.as_array_mut()?.iter_mut().zip(input) {
        view::restore(row, source)?;
        links::apply(row, &raw["links"][source["id"].as_str()?], &hidden)?;
    }
    let V::Array(rows) = rows else { return None };
    Some(rows)
}
