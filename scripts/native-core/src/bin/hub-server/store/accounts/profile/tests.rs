use super::*;
fn record(h:&str,c:&str)->String{
    format!("[hooks.state.\"plugin@source:hooks/file.json:user_prompt_submit:0:0\"]\ntrusted_hash = \"sha256:{}\"\ntrusted_content_hash = \"sha256:{}\"\n",h.repeat(64),c.repeat(64))
}
#[test]
fn codex_profile_hook_decision(){
    let main=format!("model = \"new\"\n{}",record("a","b"));
    let old=record("a","c");
    let merged=config::merge(&main,&format!("model = \"old\"\n{}",old.replace('\n',"\r\n")));
    assert_eq!(merged,format!("model = \"new\"\n{old}"));
    assert_eq!(config::merge(&main,&merged),merged);
    for other in [record("b","c"),format!("{old}enabled = false\n"),old.replace("plugin@source","other@source"),
        format!("{old}{}",record("a","d")),old.replace("sha256:","invalid:"),format!("{old}x = '''text'''\n")]{
        assert_eq!(config::merge(&main,&other),main)
    }
}
#[test]
fn shared_dirs_list(){
    assert_eq!(
        SHARED_DIRS,
        &["plugins","skills","prompts","memories","computer-use","code-review-plugin","packages"]
    );
    assert!(!SHARED_DIRS.contains(&"sessions"));
}
#[test]
fn link_dir_never_overwrites_real_directory(){
    let tmp=tempfile::tempdir().unwrap();
    let src=tmp.path().join("src");
    let dst=tmp.path().join("dst");
    fs::create_dir(&src).unwrap();
    fs::write(src.join("from-src.txt"),"src").unwrap();
    fs::create_dir(&dst).unwrap();
    fs::write(dst.join("keep.txt"),"keep").unwrap();
    link_dir(&src,&dst);
    assert!(fs::read_link(&dst).is_err());
    assert_eq!(fs::read_to_string(dst.join("keep.txt")).unwrap(),"keep");
    assert!(!dst.join("from-src.txt").exists());
}
#[test]
fn link_dir_links_missing_target_and_skips_missing_source(){
    let tmp=tempfile::tempdir().unwrap();
    let missing_src=tmp.path().join("missing-src");
    let missing_dst=tmp.path().join("missing-dst");
    link_dir(&missing_src,&missing_dst);
    assert!(missing_dst.symlink_metadata().is_err());

    let src=tmp.path().join("src");
    let dst=tmp.path().join("dst");
    fs::create_dir(&src).unwrap();
    fs::write(src.join("marker.txt"),"ok").unwrap();
    link_dir(&src,&dst);
    #[cfg(any(windows,unix))]{
        assert!(fs::read_link(&dst).is_ok());
        assert_eq!(fs::read_to_string(dst.join("marker.txt")).unwrap(),"ok");
    }
}
