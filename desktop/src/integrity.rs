use sha2::{Digest, Sha256};
use std::{fs, io::{self, Read}, path::Path};

const MANIFEST: &str = include_str!(concat!(env!("OUT_DIR"), "/integrity.json"));

pub fn packaged() -> bool {
    cfg!(hub_packaged)
}

fn native_runtime(manifest: &str) -> bool {
    let Ok(files) = serde_json::from_str::<Vec<(&str,[u8;32])>>(manifest) else {
        return false;
    };
    ["runtime/hub-server.exe", "runtime/ptyhost.exe", "runtime/hub-import.exe"].iter()
        .all(|required| files.iter().any(|(file,_)| file == required))
}

pub fn importer(root: &Path) -> io::Result<std::path::PathBuf> {
    verified_runtime(root, "runtime/hub-import.exe")
}

pub(super) fn verified_runtime(root: &Path, name: &str) -> io::Result<std::path::PathBuf> {
    let files: Vec<(&str, [u8; 32])> = serde_json::from_str(MANIFEST)?;
    let (_, digest) = files.into_iter().find(|(path, _)| *path == name)
        .ok_or(io::ErrorKind::InvalidData)?;
    let path = root.join(name);
    if !matches(&path, digest, &mut [0; 65536])? {
        return Err(io::ErrorKind::InvalidData.into());
    }
    Ok(path)
}

fn matches(path: &Path, expected: [u8; 32], buf: &mut [u8]) -> io::Result<bool> {
    let mut file = fs::File::open(path)?;
    let mut hash = Sha256::new();
    loop {
        let count = file.read(buf)?;
        if count == 0 { break; }
        hash.update(&buf[..count]);
    }
    Ok(hash.finalize()[..] == expected)
}

fn check(root: &Path, manifest: &str) -> Result<(), String> {
    let files: Vec<(&str, [u8; 32])> = serde_json::from_str(manifest)
        .map_err(|_| "설치 파일 목록이 손상됐습니다.")?;
    if files.is_empty() {
        return Err("설치 파일 목록이 비어 있습니다.".into());
    }
    let workers = std::thread::available_parallelism().map_or(1, |n| n.get().min(4));
    std::thread::scope(|scope| {
        let mut jobs = Vec::new();
        for batch in files.chunks(files.len().div_ceil(workers)) {
            let job = std::thread::Builder::new().spawn_scoped(scope, move || {
                let mut buf = vec![0; 131072];
                for &(name, expected) in batch {
                    if !matches(&root.join(name), expected, &mut buf).unwrap_or(false) {
                        return Err(format!("설치 파일이 누락되었거나 변경됐습니다.\n{name}\n원본 설치 파일로 다시 설치하세요."));
                    }
                }
                Ok(())
            }).map_err(|e| e.to_string())?;
            jobs.push(job);
        }
        for job in jobs {
            job.join().map_err(|_| "설치 파일 검사 실패")??;
        }
        Ok(())
    })
}

pub fn verify() -> Result<(), String> {
    if !packaged() {
        return Ok(());
    }
    if !native_runtime(MANIFEST) {
        return Err("서버 또는 데이터 가져오기 프로그램이 설치 목록에 없습니다.".into());
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    check(exe.parent().ok_or("설치 위치를 확인하세요.")?, MANIFEST)
}

#[test]
fn native_runtime_manifest_requires_all_components() {
    let mut files=vec![];
    for path in ["runtime/ptyhost.exe","runtime/hub-import.exe","runtime/hub-server.exe"]{
        assert!(!native_runtime(&serde_json::to_string(&files).unwrap()));
        files.push((path,[1u8;32]));
    }
    assert!(native_runtime(&serde_json::to_string(&files).unwrap()));
}

#[test]
fn detects_changed_and_missing_files() {
    let dir = std::env::temp_dir().join(format!("hub-check-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    let file = dir.join("test.js");
    let digest = Sha256::digest(b"ok").to_vec();
    let manifest = serde_json::json!([["test.js",digest]]).to_string();
    assert!(check(&dir, &manifest).is_err());
    fs::write(&file, "ok").unwrap();
    check(&dir, &manifest).unwrap();
    fs::write(&file, "no").unwrap();
    assert!(check(&dir, &manifest).is_err());
    assert!(check(&dir, "[]").is_err());
    fs::remove_file(file).unwrap();
    fs::remove_dir(dir).unwrap();
}
