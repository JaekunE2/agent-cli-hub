use super::*;
mod scope;
mod owned;
mod native;
mod image;
mod registry;
mod preview;
#[cfg(test)]mod tests;
type Params=HashMap<String,String>;
#[derive(Clone,PartialEq,Eq)]
struct Child{root:u32,start:u64,pid:u32,born:u64,exe:String}
pub(super) fn routes()->Router<Hub>{
    Router::new().route("/api/term/windows",get(list).post(close))
        .route("/api/window/shot",get(preview::shot))
        .route("/api/window/focus",post(preview::focus))
        .route("/api/console/focus",post(preview::focus))
}
fn changed()->Reply{skip("세션 상태가 변경되었습니다. 현재 작업 창을 다시 여세요.")}
async fn scope(h:&Hub,q:&Params)->Option<scope::Selection>{
    let (terms,_)=h.host.display(&h.auth.token).await.ok()?;
    scope::select(q,&terms)
}
async fn list(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    if !sessions::local(&headers){return denied()}
    let Some(w)=scope(&h,&q).await else{return changed()};
    let roots=w.roots.clone();
    let Ok((kids,mut windows))=spawn_blocking(move||{
        let kids=owned::children(&roots);
        let windows=native::enumerate(&kids);
        (kids,windows)
    }).await else{return offline()};
    if !scope(&h,&q).await.is_some_and(|current|current.owner==w.owner&&current.roots==w.roots&&
        current.children.iter().zip(&w.children).all(|(a,b)|a["id"]==b["id"])){return changed()}
    for row in &mut windows{
        let title=crate::redaction::clean(text(&row["title"]),&h.auth.token);
        row["title"]=json!(title);
    }
    registry::remember(&windows,&kids);
    done(json!({"ok":true,"windows":windows,"terminals":w.children,"error":null}))
}
async fn close(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>,Json(b):Json<V>)->Reply{
    if !sessions::local(&headers){return denied()}
    let Some(w)=scope(&h,&q).await else{return changed()};
    let Some(t)=w.children.iter().find(|t|t["id"]==b["termId"]&&t["startedAt"]==b["expectedStartedAt"])
        else{return changed()};
    let body=json!({"id":t["id"],"startedAt":t["startedAt"]});
    match action::run(h,"close",body,Some(headers)).await{
        Ok(_)=>done(json!({"ok":true,"closeRequested":true})),
        Err(e)=>e
    }
}
