use super::*;
impl Bridge{
    pub(in super::super) async fn observe(&self,mode:&str)->Result<V>{
        let mut o=self.ui().await?;
        let pkg=text(&o["foreground"]).split('/').next().unwrap_or("");
        if mode=="web"||matches!(mode,"auto"|"")&&matches!(pkg,"com.android.chrome"|"org.chromium.chrome"){
            let raw=self.get("web?links=1&max=2500&dialog=leave").await;
            let page=match raw{Ok(p)=>p,Err(_) if mode!="web"=>return Ok(o),Err(e)=>return Err(e)};
            if page["dialogs"].as_array().is_some_and(|v|!v.is_empty()){return Err(DENY)}
            let url=reqwest::Url::parse(text(&page["url"])).map_err(|_|DENY)?;
            if !matches!(url.scheme(),"http"|"https")||!url.username().is_empty()||url.password().is_some(){return Err(DENY)}
            let links:Vec<_>=rows(&page["links"]).iter().take(120).map(|e|json!({
                "i":e["i"],"text":clean(text(&e["text"]),80),"clickable":true,"type":e["type"],
                "href":text(&e["href"]).split(['?','#']).next().unwrap_or("")
            })).collect();
            if links.is_empty()&&mode!="web"{return Ok(o)}
            o["web"]=true.into();o["elements"]=links.into();o["text"]=clean(text(&page["text"]),2500).into();
            o["location"]=format!("{}{}",url.origin().ascii_serialization(),url.path()).into();
            guard::screen(&o)?;
        }
        Ok(o)
    }
}
