use super::*;
#[test]
fn every_split_hides_its_marker_and_keeps_fenced_code(){
    let marker="[[HUB_PROGRESS|0123456789abcdeffedcba98|45|[Build] 검사 중]]";
    let sample=format!("앞\n```txt\n{marker}\n```\n  {marker}\r\n끝\n{marker}");
    for i in sample.char_indices().map(|(i,_)|i){
        let mut parser=Lines::default();
        let mut found=vec![];
        let mut collect=|s:&str|found.push(s.to_string());
        let a=parser.write(&sample[..i],false,&mut collect);
        let b=parser.write(&sample[i..],true,&mut collect);
        assert_eq!(a+&b,format!("앞\n```txt\n{marker}\n```\n끝\n"));
        assert_eq!(found,vec![marker,marker]);
    }
}
#[test]
fn regular_text_is_immediate(){
    let mut p=Lines::default();
    assert_eq!(p.write("답변",false,|_|panic!()),"답변");
    assert_eq!(p.write("입니다\n[",false,|_|panic!()),"입니다\n");
    assert_eq!(p.write("JSON]",true,|_|panic!()),"[JSON]");
}
