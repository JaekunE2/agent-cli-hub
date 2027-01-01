use super::*;
use std::io::Read;

pub(super) struct Plan {
    pub digest: String,
    files: Vec<(PathBuf,String)>,
    dirs: Vec<PathBuf>,
    bytes: u64,
}

fn hash(path: &Path, length: u64) -> Option<String> {
    if !directory(path.parent()?) || !plain(path)?.is_file() { return None }
    let mut reader = fs::File::open(path).ok()?.take(length + 1);
    let mut buffer = [0; 65536];
    let mut digest = Sha256::new();
    loop {
        let n = reader.read(&mut buffer).ok()?;
        if n == 0 { break }
        digest.update(&buffer[..n]);
    }
    (reader.limit() == 1).then(|| crate::hex(&digest.finalize()))
}

pub(super) fn read(root: &Path, rel: &str) -> Option<Plan> {
    let mut plan = Plan{digest:String::new(),files:vec![],dirs:vec![],bytes:0};
    let mut pending = vec![root.to_owned()];
    let mut sum = Sha256::new();
    sum.update(rel);
    let mut count = 1;
    while let Some(path) = pending.pop() {
        let meta = plain(&path)?;
        if protected(&path) || meta.modified().ok()?.elapsed().ok()?.as_secs() < 7*86400 { return None }
        sum.update(format!("\0{}\0{:?}",path.strip_prefix(root).ok()?.to_str()?,meta.modified().ok()?));
        if meta.is_dir() && directory(&path) {
            let mut entries = vec![];
            for entry in fs::read_dir(&path).ok()? {
                count += 1;
                if count > 2048 { return None }
                entries.push(entry.ok()?.path());
            }
            entries.sort();
            pending.extend(entries);
            plan.dirs.push(path);
        } else if meta.is_file() && matches!(path.extension()?.to_str()?,
            "tmp"|"obj"|"o"|"pdb"|"cache"|"rmeta"|"rlib"|"part"|"exp"|"lib") {
            plan.bytes = plan.bytes.checked_add(meta.len())?;
            if plan.bytes > 64*1024*1024 { return None }
            let digest = hash(&path, meta.len())?;
            sum.update(&digest);
            plan.files.push((path,digest));
        } else { return None }
    }
    plan.digest = crate::hex(&sum.finalize());
    Some(plan)
}

impl Plan {
    pub(super) fn apply(self) -> Option<Value> {
        for (path, digest) in &self.files {
            let size = plain(path)?.len();
            if size > self.bytes || &hash(path,size)? != digest { return None }
            fs::remove_file(path).ok()?;
        }
        // A new or unlisted child prevents removal. Never recursively remove a directory.
        for path in self.dirs.iter().rev() {
            if !directory(path) { return None }
            fs::remove_dir(path).ok()?;
        }
        Some(json!({"ok":true,"removedFiles":self.files.len(),"freedBytes":self.bytes}))
    }
}
