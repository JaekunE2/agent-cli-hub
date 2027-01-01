use super::*;
const PREFIX:&str="/api/webapps/ai-relay/view/";
const JS:&str="text/javascript; charset=utf-8";
const CSS:&str="text/css; charset=utf-8";

fn selected(query:&str)->bool{
    let mut tabs=0;
    for pair in query.split('&'){
        match pair{
            "integrated"|"integrated="|"duet"|"duet="|"grok"|"grok="|"bird"|"bird="=>tabs+=1,
            "compact=1"|"theme=light"|"theme=dark"=>(),
            _=>return false,
        }
    }
    tabs==1
}

// Only first-party bytes compiled with this Hub may run on its origin.
pub(super) fn asset(uri:&Uri)->Option<(&'static str,&'static [u8])>{
    macro_rules! file{($name:literal)=>{include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"),"/../../apps/ai-relay/",$name))}}
    Some(match uri.path().strip_prefix(PREFIX)?{
        "" if selected(uri.query()?)=>("text/html; charset=utf-8",file!("index.html")),
        "style.css"=>(CSS,file!("style.css")),
        "integrated.css"=>(CSS,file!("integrated.css")),
        "client.js"=>(JS,file!("admin.js")),
        "integrated-ui.js"=>(JS,file!("integrated-ui.js")),
        "integrated-form.js"=>(JS,file!("integrated-form.js")),
        "integrated-avatar.js"=>(JS,file!("integrated-avatar.js")),
        "integrated-board.js"=>(JS,file!("integrated-board.js")),
        "integrated-direct.js"=>(JS,file!("integrated-direct.js")),
        "integrated-team.webp"=>("image/webp",file!("integrated-team.webp")),
        _=>return None,
    })
}

pub(super) async fn page(uri:&Uri)->Option<Response>{
    let (mime,body)=asset(uri)?;
    if !registered(&all().await){return None}
    Some(([("content-type",mime),("cache-control","no-store"),("referrer-policy","no-referrer"),
        ("x-content-type-options","nosniff"),("cross-origin-resource-policy","same-origin"),
        ("content-security-policy","default-src 'self'; object-src 'none'; frame-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'")],body).into_response())
}
