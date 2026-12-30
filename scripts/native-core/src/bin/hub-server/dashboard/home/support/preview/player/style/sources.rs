use super::*;
use reqwest::Url;
fn path(url:&Url)->Option<String>{
    if url.origin().ascii_serialization()!="https://preview.invalid"{return None}
    let raw=url.path().strip_prefix('/')?;
    Some(percent_encoding::percent_decode_str(raw).decode_utf8().ok()?.into_owned())
}
impl Player{
    pub async fn entry_frame(&mut self)->Result<String>{
        let tree=self.browser.tab("Page.getFrameTree",json!({})).await.map_err(|_|IO)?;
        let f=&tree["frameTree"]["frame"];
        let url=Url::parse(text(&f["url"])).map_err(|_|CONFLICT)?;
        if path(&url).as_deref()!=Some(&self.entry)||url.query().is_some()||url.fragment().is_some(){
            return Err(CONFLICT)
        }
        f["id"].as_str().map(String::from).ok_or(IO)
    }
    pub(super) async fn sources(&mut self)->Result<BTreeMap<String,Fingerprint>>{
        let b=&mut self.browser;
        let tree=b.tab("Page.getFrameTree",json!({})).await.map_err(|_|IO)?;
        let base=Url::parse(text(&tree["frameTree"]["frame"]["url"])).map_err(|_|CONFLICT)?;
        let root=b.tab("DOM.getDocument",json!({"depth":0})).await.map_err(|_|IO)?;
        let css=r#"link[rel~="stylesheet" i][href]:not([disabled]):not([integrity]):not([rel~="alternate" i])"#;
        let links=b.tab("DOM.querySelectorAll",json!({"nodeId":root["root"]["nodeId"],"selector":css})).await.map_err(|_|IO)?;
        let mut names=vec![self.entry.clone()];
        for id in rows(&links["nodeIds"]).iter().take(64){
            let v=b.tab("DOM.getAttributes",json!({"nodeId":id})).await.map_err(|_|IO)?;
            let attr=|k:&str|rows(&v["attributes"]).chunks_exact(2).find(|r|r[0]==k).map_or("",|r|text(&r[1]));
            if !matches!(attr("media").trim().to_lowercase().as_str(),""|"all"){continue}
            if let Some(n)=base.join(attr("href")).ok().as_ref().and_then(path).filter(|s|s.ends_with(".css")){
                names.push(n);
            }
        }
        let seen=self.served.lock().map_err(|_|IO)?;
        Ok(names.into_iter().filter_map(|n|Some((n.clone(),*seen.get(&n)?))).collect())
    }
}
