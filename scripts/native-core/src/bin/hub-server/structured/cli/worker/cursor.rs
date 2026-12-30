use super::*;
use crate::library::files;

// Cursor's Windows installer can place its runtime under LocalAppData without
// adding the launcher to PATH. Only accept a complete, local pair.
pub(super) fn installed(root:&Path,args:&V)->Option<V>{
    if !root.is_absolute()||!files::directory(root).ok()?{return None}
    let regular=|file:&Path|{
        let len=file.symlink_metadata().ok()?.len();
        if len==0{return None}
        crate::archive::file::checked(file,len).map(|_|())
    };
    let pair=|dir:&Path|{
        if !files::directory(dir).ok()?{return None}
        let node=dir.join("node.exe");
        let entry=dir.join("index.js");
        regular(&node)?;
        regular(&entry)?;
        let mut argv=vec![json!(entry)];
        argv.extend_from_slice(rows(args));
        Some(json!({"cmd":node,"args":argv}))
    };
    if let Some(exe)=pair(root){return Some(exe)}
    let versions=root.join("versions");
    if !files::directory(&versions).ok()?{return None}
    let valid=regex::Regex::new(r"^[0-9]{4}\.[0-9]{2}\.[0-9]{2}(?:-[0-9]{2}-[0-9]{2}-[0-9]{2})?-[a-fA-F0-9]+$").ok()?;
    let mut dirs:Vec<_>=std::fs::read_dir(&versions).ok()?.flatten().filter(|e|
        e.file_name().to_str().is_some_and(|s|valid.is_match(s))).map(|e|e.path()).collect();
    dirs.sort_unstable();
    dirs.into_iter().rev().find_map(|p|pair(&p))
}

#[test]
fn only_complete_installed_pairs(){
    let temp=tempfile::tempdir().unwrap();
    let root=temp.path();
    let args=json!(["acp"]);
    let add=|release:&str,complete:bool|{
        let p=root.join("versions").join(release);
        std::fs::create_dir_all(&p).unwrap();
        std::fs::write(p.join("node.exe"),b"not executable").unwrap();
        if complete{std::fs::write(p.join("index.js"),b"fixture").unwrap()}
        p
    };
    add("2026.01.03-not-a-version",true);
    add("2026.01.04-bb",false);
    assert!(installed(root,&args).is_none());
    add("2026.01.01-aa",true);
    let expected=add("2026.01.02-00-00-01-abc",true);
    let exe=installed(root,&args).unwrap();
    assert_eq!(exe["cmd"],json!(expected.join("node.exe")));
    assert_eq!(exe["args"],json!([expected.join("index.js"),"acp"]));
}
