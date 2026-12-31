use super::*;
pub(in super::super) fn routes()->Router<Hub>{
    let mut r=Router::new().route("/api/dots/app",get(app));
    for op in ["guide","relay/status","sessions","jobs"]{r=r.route(&format!("/api/dots/{op}"),get(read))}
    for op in ["profiles","login","install","mcp-register","sessions/mode","sessions/share","sessions/decide","read-session","artifact","dispatch","open-hub-session","handoff-session",
        "list","query-all","insights","messages","run","send","relay/config","relay/thread/{id}/toggle","relay/thread/{id}/reset"]{
        r=r.route(&format!("/api/dots/{op}"),post(update))
    }
    r.route("/api/dots/relay/recovery",get(read).post(update))
        .route("/api/dots/relay/diagnose",post(update))
        .route("/api/dots/send-files",post(update).layer(axum::extract::DefaultBodyLimit::max(28<<20)))
        .route("/api/dots/handoff-session-files",post(update).layer(axum::extract::DefaultBodyLimit::max(28<<20)))
}
async fn app(State(h):State<Hub>,x:HeaderMap)->Response{
    if h.port!=7777||!sessions::local(&x){return error(NO).into_response()}
    let page=tokio::task::spawn_blocking(||{
        let p=env::current_dir().ok()?.join("public/dots-app.html");
        profiles::clean(&p).then(||files::read(&p,2<<20).ok().flatten()).flatten()
    }).await.ok().flatten();
    let Some(body)=page else{return error(IO).into_response()};
    ([("cache-control","no-store"),("content-type","text/html; charset=utf-8"),
        ("referrer-policy","no-referrer"),("x-content-type-options","nosniff")],body).into_response()
}
async fn read(State(h):State<Hub>,x:HeaderMap,OriginalUri(u):OriginalUri,Query(q):Query<HashMap<String,String>>)->Response{
    let mut b=json!(q);
    if u.path()=="/api/dots/jobs"{
        let mut parsed=reqwest::Url::parse("http://localhost/").unwrap();
        parsed.set_query(u.query());
        b["keys"]=parsed.query_pairs().filter(|(k,_)|k=="key").take(24).map(|(_,v)|V::String(v.into_owned())).collect();
    }
    serve(h,x,u,b,false).await
}
async fn update(State(h):State<Hub>,x:HeaderMap,OriginalUri(u):OriginalUri,Json(b):Json<V>)->Response{
    serve(h,x,u,b,true).await
}
async fn serve(h:Hub,x:HeaderMap,u:Uri,b:V,write:bool)->Response{
    let chat=matches!(u.path().strip_prefix("/api/dots/"),Some("list"|"messages"|"insights"|"send"|"relay/status"|"jobs"|"guide"|"sessions"));
    if !(local(&h,&x)||chat&&local_chat(&h,&x)){return error(NO).into_response()}
    if !b.is_object(){return error(INVALID).into_response()}
    let result=tokio::task::spawn_blocking(move||{
        let op=u.path().strip_prefix("/api/dots/").ok_or(INVALID)?;
        if op=="relay/recovery"{return relay::recovery::serve(&b,write)}
        dispatch(h,op,&b)
    }).await.unwrap_or(Err(IO));
    let mut out=match result{Ok(v) if v["pending"]==true=>(Code::ACCEPTED,Json(v)).into_response(),Ok(v)=>Json(v).into_response(),Err(e)=>error(e).into_response()};
    out.headers_mut().insert("cache-control","private, no-store".parse().unwrap());
    out
}
