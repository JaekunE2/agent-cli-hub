use super::*;
use crate::code::review::Kind;
#[test]
fn exact_single_file_patch(){
    let source="a\r\nb\r\nc";
    let update="*** Begin Patch\n*** Update File: a.md\n@@\n-b\n+changed\n*** End Patch";
    assert_eq!(patch::apply(update,"a.md",source).as_deref(),Some("a\r\nchanged\r\nc"));
    assert!(patch::apply(update,"other.md",source).is_none());
    let diff="--- a/a.md\n+++ b/a.md\n@@ -2 +2 @@\n-b\n+d\n";
    assert_eq!(patch::apply(diff,"a.md","a\nb\nc\n").as_deref(),Some("a\nd\nc\n"));
    assert!(patch::apply(diff,"a.md","b\nabc\n").is_none());
    let fenced=format!("```diff\ndiff --git a/a.md b/a.md\nindex 1aa2..2bb3 100644\n{diff}```");
    let parsed=patch::normalize(&fenced).unwrap();
    assert_eq!(patch::apply(&parsed,"a.md","a\nb\n").as_deref(),Some("a\nd\n"));
    assert!(patch::apply(&parsed,"other.md","a\nb\n").is_none());
    assert!(patch::path(&parsed.replace("100644","120000")).is_none());
    assert!(patch::apply(&format!("{diff}{diff}"),"a.md","a\nb\n").is_none());
}
#[test]
fn exact_approval_details(){
    let args=json!({"old_text":"aa","new_text":"x"});
    assert!(preview::build("edit_file",&args,"f","aaa",Kind::Text).is_none());
    let review=|new:&str|preview::title("","workspace","a.md","a\nb\n",Some(new),Kind::Text);
    assert!(review("a\nc\n").unwrap().contains("2행 1열"));
    assert!(review("a\u{202e}").is_none());
    assert!(review(&"a".repeat(2200)).is_none());
    assert!(review("password=12345678").is_none());
}
