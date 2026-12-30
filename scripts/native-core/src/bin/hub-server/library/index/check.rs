use super::*;

#[test]
fn headings_aliases_sources_and_backlinks(){
    let mut pages=[
        json!({"id":"개념/해양.md","text":"[조석](./조석.md) [[달]] [[달#없음]] [[달#중복]] [외부](https://sample.org/skip.md)\n~~~\n[[무시]]\n~~~"}),
        json!({"id":"개념/조석.md","text":"[[../달 모델|달]]\n출처: 책"}),
        json!({"id":"달 모델.md","text":"---\naliases: [달]\n---\n## 중복\n## 중복\n^[문헌]"})
    ];
    let result=inspect(&mut pages,Some("[[개념/해양]] [[concepts/gone]]"));
    assert_eq!(result["missing"],json!(["concepts/gone"]));
    assert_eq!(pages[0]["out"],json!(["개념/조석.md","달 모델.md"]));
    assert_eq!(pages[0]["broken"],json!(["달#없음"]));
    assert_eq!(pages[0]["ambiguous"],json!(["달#중복"]));
    assert_eq!(pages[2]["back"],json!(["개념/해양.md","개념/조석.md"]));
    assert_eq!(pages[2]["noSource"],false);
    assert_eq!(pages[1]["unlisted"],true);
}
#[test]
fn existing_index_is_preserved(){
    let d=tempfile::tempdir().unwrap();
    let file=d.path().join("index.md");
    std::fs::write(&file,"사용자 색인").unwrap();
    assert!(super::super::index::record(d.path(),"raw/sample.md",true,"text").is_err());
    assert_eq!(std::fs::read_to_string(file).unwrap(),"사용자 색인");
}
