use super::*;
use regex::Regex;
mod extensions;
use std::collections::HashMap;
pub struct Page{
    pub html:String,
    pub revision:String,
    pub packed:[OnceCell<Arc<relay::bundle::Release>>;2],
    pub assets:HashMap<String,Asset>
}
pub fn load(old:Option<&Page>)->Option<Page>{
    let index=files::read("/")?;
    let text=std::str::from_utf8(&index.body).ok()?;
    if !text.contains("</html>")||!text.contains("<head>"){return None}
    let mut hash=Sha256::new();
    let (tags,plugins)=extensions::load(old)?;
    let text=text.replacen("<!--plugins-->",&tags,1)
        .replacen("<head>","<head><script>window.HUB_NATIVE_WEB_APPS=true</script>",1);
    hash.update(locale::language());
    hash.update(tags);
    hash.update(b"/");
    hash.update(index.digest);
    let mut urls=Vec::new();
    let re=Regex::new(r#"(?i)<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["'](/[^"'?#]+?\.(?:js|css))(?:[?#][^"']*)?["']"#).ok()?;
    for m in re.captures_iter(&text){
        let url=&m[1];
        if !urls.iter().any(|v|v==url){urls.push(url.to_owned())}
    }
    let base:Vec<_>=urls.iter().filter(|url|!plugins.contains_key(*url)).cloned().collect();
    let mut assets=read_assets(&base,old)?;
    assets.extend(plugins);
    for url in urls{
        hash.update(&url);
        hash.update(assets.get(&url)?.digest);
    }
    if !assets.contains_key("/app.js")||!assets.contains_key("/styles.css"){return None}
    let revision=hex(&hash.finalize()[..8]);
    let re=Regex::new(r#"((?:src|href)="/[^"?]+\.(?:css|js))""#).ok()?;
    let html=re.replace_all(&text,&*format!("$1?v={revision}\"")).into_owned();
    Some(Page{html,revision,assets,packed:Default::default()})
}
pub fn seed()->String{
    files::disk("data/ui-prefs.json").and_then(|b|serde_json::from_slice(&b).ok())
        .map(|v|crate::layout::seed(&v)).unwrap_or_default()
}
// Keep the legacy revision in document order. Limit concurrent reads to three, only on the first request.
fn read_assets(urls:&[String],old:Option<&Page>)->Option<HashMap<String,Asset>>{
    use std::{thread,sync::atomic::{AtomicUsize,Ordering}};
    let cursor=AtomicUsize::new(0);
    let read=||{
        let mut batch=Vec::new();
        while let Some(url)=urls.get(cursor.fetch_add(1,Ordering::Relaxed)){
            let Some(file)=files::validated(url,old.and_then(|p|p.assets.get(url)))else{
                cursor.store(urls.len(),Ordering::Relaxed);
                return None
            };
            batch.push((url.clone(),file));
        }
        Some(batch)
    };
    let n=thread::available_parallelism().map_or(1,|n|n.get().min(3));
    thread::scope(|scope|{
        let handles=(1..n).filter_map(|_|thread::Builder::new().stack_size(4<<20).spawn_scoped(scope,read).ok()).collect::<Vec<_>>();
        let mut assets=HashMap::with_capacity(urls.len());
        assets.extend(read()?);
        for h in handles{assets.extend(h.join().ok()??)}
        Some(assets)
    })
}
