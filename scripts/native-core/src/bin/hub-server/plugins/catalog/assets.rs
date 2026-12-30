use super::*;

// Only browser files explicitly shipped by this Hub build. Never serve
// manifests, server entry points, secrets or arbitrary local plugin code.
const UI:&[(&str,&str)]=&[("web-apps","ui.js"),("call-digest","ui.js"),("requests","ui.js"),("pickle","ui.js"),("hub-cleanup","ui.js"),("drives","drive.js"),("drives","ui.js")];

pub(crate) fn asset(url:&str)->Option<String>{
    let (id,name)=url.strip_prefix("/plugins/")?.split_once('/')?;
    if !enabled(id)||!UI.contains(&(id,name))&&(id,name)!=("web-apps","frame.js"){return None}
    Some(format!("plugins/{id}/{name}"))
}
pub(crate) fn tags()->String{
    let mut out=String::new();
    for (id,file) in UI{
        let url=format!("/plugins/{id}/{file}");
        let Some(p)=asset(&url)else{continue};
        if !p.split('/').scan(std::path::PathBuf::new(),|dir,n|{dir.push(n);Some(dir.clone())})
            .all(|target|crate::history::files::plain(&target).is_some()){continue}
        out.push_str(&format!(r#"<script src="{url}"></script>"#));
    }
    out
}
