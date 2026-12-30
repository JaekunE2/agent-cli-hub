use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};

#[test]
fn reject_unsafe_paths(){
    for name in [".env.local","app/.GIT/x","COM2.txt","sub/LPT¹","bad/./path","trailing. ",
        "a/b:stream","CONIN$","../outside","//remote/a","dir\\name","a//b","folder/NUL.txt"]{
        assert!(relative(name).is_err(),"{name}");
    }
}

#[test]
fn deflate_utf8(){
    let bytes=STANDARD.decode("UEsDBBQAAAgIAC5knV0t2TbXBAAAAAIAAAAWAAAAZml4dHVyZS/slbEv7YyM7J28LnR4dPP3BgBQSwECFAAUAAAICAAuZJ1dLdk21wQAAAACAAAAFgAAAAAAAAAAAAAAgAEAAAAAZml4dHVyZS/slbEv7YyM7J28LnR4dFBLBQYAAAAAAQABAEQAAAA4AAAAAAA=").unwrap();
    let dir=tempfile::tempdir().unwrap();
    let cwd=unpack(dir.path(),bytes).unwrap();
    assert_eq!(fs::read(cwd.join("앱/파일.txt")).unwrap(),b"OK");
}
