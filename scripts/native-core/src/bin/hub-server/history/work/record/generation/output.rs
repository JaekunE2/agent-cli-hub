use super::digest;

// A fragment of a larger file is not proof of the final bytes. Accept only
// one complete postimage whose LF or CRLF encoding matches the version.
pub(super) fn matches(diff:&str,hash:&str)->bool{
    let Some((header,body))=diff.split_once('\n')else{return false};
    let Some(range)=header.split_whitespace().nth(2).and_then(|s|s.strip_prefix('+'))else{return false};
    let (start,count)=range.split_once(',').unwrap_or((range,"1"));
    if !header.starts_with("@@ -")||start!="1"{return false}
    let mut lines=vec![];
    for line in body.lines(){
        if line.starts_with('-')||line=="\\ No newline at end of file"{continue}
        let Some(value)=line.strip_prefix('+').or_else(||line.strip_prefix(' '))else{return false};
        lines.push(value);
    }
    if lines.is_empty()||count.parse::<usize>().ok()!=Some(lines.len()){return false}
    for sep in ["\n","\r\n"]{
        let mut bytes=lines.join(sep);
        if digest(bytes.as_bytes())==hash{return true}
        bytes.push_str(sep);
        if digest(bytes.as_bytes())==hash{return true}
    }
    false
}

#[test]
fn whole_output_matches_but_missing_lines_and_rewrites_do_not(){
    let patch="@@ -1,2 +1,2 @@\n one\n-old\n+two";
    for text in ["one\ntwo","one\ntwo\n","one\r\ntwo\r\n"]{
        assert!(matches(patch,&digest(text.as_bytes())));
    }
    assert!(!matches(patch,&digest(b"one\nnew")));
    assert!(!matches("@@ -1 +2 @@\n-old\n+two",&digest(b"two")));
    assert!(!matches("@@ -1 +1,2 @@\n-old\n+two",&digest(b"two")));
}
