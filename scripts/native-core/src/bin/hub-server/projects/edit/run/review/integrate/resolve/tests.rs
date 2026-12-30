use super::*;
#[test]
fn numbered_replacements_preserve_context_and_reject_invalid_output(){
    let s="keep\r\n<<<<<<< HEAD\r\nleft\r\n||||||| base\r\nold\r\n=======\r\nright\r\n>>>>>>> task\r\nkeep\n";
    let mut input=vec![];
    let parts=sections::split("src/file.rs",s,&mut input).unwrap();
    assert!(!json!(input).to_string().contains("keep"));
    assert_eq!(input[0]["base"],"old\r\n");
    let ok=json!({"resolutions":[{"id":1,"text":"left\nright"}]});
    let rows=answer::checked(&ok,1,"").unwrap();
    assert_eq!(sections::apply(s,&parts,rows).unwrap(),"keep\r\nleft\r\nright\r\nkeep\n");
    for row in [json!({"id":1,"text":"foo","path":"x"}),json!({"id":"1","text":"foo"}),
        json!({"id":1,"text":"<<<<<<< bad"}),json!({"id":1,"text":"private-value"}),
        json!({"id":2,"text":"foo"}),json!({"id":1,"text":"a\rb"})]{
        assert!(answer::checked(&json!({"resolutions":[row]}),1,"private-value").is_none())
    }
    assert!(answer::checked(&json!({"resolutions":[rows[0],rows[0]]}),2,"").is_none());
    for invalid in ["=======\n","<<<<<<<\n<<<<<<<\n=======\n>>>>>>>\n","<<<<<<<\ntext"]{
        assert!(sections::split("file",invalid,&mut vec![]).is_none())
    }
}
