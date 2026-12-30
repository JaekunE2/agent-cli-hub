use super::*;
fn best<'a>(rows:&'a V,key:&str,title:&str)->Option<(&'a V,&'a str,f64)>{
    let mut top=None;
    let mut score=-1.0;
    for item in rows.as_array()?{
        let Some(found)=item.pointer(key).and_then(V::as_str) else{continue};
        let n=similarity(title,found);
        if n>score{score=n;top=Some((item,found,n))}
    }
    top
}
pub fn select(p:&V,found:&str)->V{
    let mut out=json!({"ok":true,"via":"semanticscholar","found":found});
    for (from,to) in [("year","year"),("externalIds","ids"),("abstract","abstract")]{
        if let Some(value)=p.get(from){out[to]=value.clone()}
    }
    out
}
pub async fn find(title:&str,client:&impl Source,failed:&mut bool)->V{
    let res=client.get(endpoint(SCHOLAR,"search",&[
        ("limit","3"),("fields","title,year,externalIds,abstract"),("query",title)])).await;
    *failed|=res.is_err();
    let s=res.unwrap_or_default();
    let first=best(&s["data"],"/title",title);
    if let Some((p,t,n))=first{
        if n>=0.8{return select(p,t)}
    }
    let res=client.get(endpoint(CROSS,"",&[("rows","3"),("query.bibliographic",title)])).await;
    *failed|=res.is_err();
    let c=res.unwrap_or_default();
    let second=best(&c["message"]["items"],"/title/0",title);
    if let Some((p,t,n))=second{
        if n>=0.8{return json!({"ok":true,"via":"crossref-title","found":t,"doi":p["DOI"]})}
    }
    json!({"ok":false,"via":"search","found":first.or(second).map(|x|x.1)})
}
