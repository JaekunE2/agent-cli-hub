use super::*;
use std::cell::RefCell;

struct Mock(RefCell<Vec<Result<V,()>>>);
impl net::Source for Mock{
    async fn get(&self,url:reqwest::Url)->Result<V,()>{
        assert_eq!(url.scheme(),"https");
        self.0.borrow_mut().remove(0)
    }
}
async fn check(fields:&str,responses:Vec<Result<V,()>>)->V{
    let bib=format!("@article{{k,title={{The {{Fast}} Test}}{fields}}}");
    let entries=input::parse(&bib,true).unwrap();
    let client=Mock(RefCell::new(responses));
    let r=verify::check(&entries[0],&client).await;
    assert!(client.0.borrow().is_empty());
    r
}
#[test]
fn parse(){
    for bad in ["", "@article{bad,title={", "@book{../evil,title={test}}","@book{CON,title={test}}",
        "@book{key,title={test}} @book{Key,title={test}}"]{
        assert!(input::parse(bad,true).is_err(),"{bad}")
    }
    let rows=input::parse("@string{abc={one}} @book{computer, Title=abc # { two}}",true).unwrap();
    assert_eq!(rows[0].field("title"),"one two");
}
#[tokio::test]
async fn doi(){
    let data=json!({"message":{"title":["The Fast Test"],"abstract":"<p>hello</p>"}});
    let r=check(",doi={https://doi.org/10.1/test}",vec![Ok(data.clone()),Err(()),Ok(data)]).await;
    assert_eq!(r["abstract"],"hello");
    let r=check(",doi={10.1/test}",vec![Ok(json!({"message":{"title":["Wrong"]}}))]).await;
    assert_eq!(r["ok"],false);
}
#[tokio::test]
async fn arxiv(){
    let a=net::atom(b"<feed><title>Wrong</title><entry><title>The Fast Test</title><summary>A &amp; B</summary></entry></feed>").unwrap();
    let r=check(",journal={arXiv:1234.56789}",vec![Ok(a)]).await;
    assert_eq!(r["abstract"],"A & B");
    let d=tempfile::tempdir().unwrap();
    let row=output::emit(r,Some(d.path()),Path::new("refs.bib")).unwrap();
    assert!(row.get("abstract").is_none());
    assert_eq!(fs::read_to_string(d.path().join("k.txt")).unwrap(),"The Fast Test\nsource: arxiv\n\nA & B\n");
}
#[tokio::test]
async fn search(){
    let r=check("",vec![Ok(json!({"data":[{"title":"Test"},{"title":"The Fast Test","year":2020}]}))]).await;
    assert_eq!(r["year"],2020);
    let r=check("",vec![Err(()),Ok(json!({"message":{"items":[{"title":["The Fast Test"]}]}}))]).await;
    assert_eq!(r["via"],"crossref-title");
    assert_eq!(check("",vec![Err(()),Err(())]).await["note"],"lookup unavailable");
}
