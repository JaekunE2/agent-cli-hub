use super::*;
pub(super) async fn get(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<HashMap<String,String>>)->Reply{
    if !sessions::local(&headers){return denied()}
    let id=q.get("id").map_or("",String::as_str);
    let empty=||done(json!({"rows":[]}));
    if id.is_empty()||id.len()>16||!id.bytes().all(|b|b.is_ascii_digit()){return empty()}
    let mut expected=json!({});
    for key in ["expectedSessionId","expectedStartedAt"]{
        if let Some(v)=q.get(key){expected[key]=json!(v)}
    }
    match host::call(&h,id,"send-trace",&expected,&V::Null,false).await{
        Ok(v)=>done(v),
        Err((Code::NOT_FOUND,_))=>empty(),
        Err(e)=>e
    }
}
