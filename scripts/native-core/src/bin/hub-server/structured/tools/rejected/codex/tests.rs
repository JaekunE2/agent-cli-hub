use super::*;
fn diff(body:&str,src:&str)->Option<String>{
    let patch=format!("*** Begin Patch\n*** Update File: note.txt\n{body}\n*** End Patch");
    convert(&patch,|p,_|Some((p.into(),src.into())))
}
#[test]
fn replacement_and_new_file(){
    let change=diff("-old\n+new","first\nold\nend\n").unwrap();
    assert!(change.ends_with("@@ -2,1 +2,1 @@\n-old\n+new\n"));
    let add=convert("*** Begin Patch\n*** Add File: demo\n+a\n+\n*** End Patch",|p,is_new|
        is_new.then_some((p.into(),String::new()))).unwrap();
    assert!(add.contains("new file mode 100644\n--- /dev/null\n+++ b/demo\n@@ -0,0 +1,2 @@\n+a\n+\n"));
}
#[test]
fn trailing_bytes_and_anchor(){
    let change=diff("@@ header\n-a\n+b\n*** End of File","a\r\nheader\r\na").unwrap();
    assert!(change.ends_with("@@ -3,1 +3,1 @@\n-a\n\\ No newline at end of file\n+b\n\\ No newline at end of file\n"));
    let edits=diff("@@\n-x\n+y\n+z\n@@\n-b\n+c","x\r\na\r\nb\r\n").unwrap();
    assert!(edits.ends_with("@@ -3,1 +4,1 @@\n-b\r\n+c\r\n"));
    assert!(diff("@@\n-foo  \n+bar","  foo\n").unwrap().ends_with("-  foo\n+bar\n"));
}
#[test]
fn stale_ambiguous_or_destructive_is_rejected(){
    assert!(diff("-a\n+b","a\na\n").is_none());
    assert!(diff("@@\n-a\n+b","x\n").is_none());
    assert!(diff("@@\n+x","a\n").is_none());
    assert!(diff("@@\n a\n*** Delete File: a","a\n").is_none());
    assert!(diff("@@\n a","a\n").is_none());
    assert!(diff("@@\n-a\n+b\n*** End of File","a\nc\n").is_none());
}
