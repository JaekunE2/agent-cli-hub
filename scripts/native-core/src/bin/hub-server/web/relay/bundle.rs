use super::super::{page::Page,Asset};
mod lazy;
use regex::Regex;
use std::collections::HashMap;

pub struct Release{
    pub html:String,
    pub assets:HashMap<String,Asset>,
}
impl Release{
    pub fn build(page:&Page,remote:bool)->Option<Self>{
        let html=if remote{crate::plugins::relay::assets::filter(&page.html).into_owned()}else{page.html.clone()};
        let mut pack=Self{html,assets:HashMap::new()};
        pack.combine(page,true,remote)?;
        pack.combine(page,false,remote)?;
        Some(pack)
    }
    fn combine(&mut self,page:&Page,js:bool,remote:bool)->Option<()>{
        let pattern=if js{r#"<script\s+src="(/[^"?#]+\.js)(?:\?[^"]*)?"\s*></script>"#}
            else{r#"<link\s+rel="stylesheet"\s+href="(/[^"?#]+\.css)(?:\?[^"]*)?"\s*>"#};
        let tags=Regex::new(pattern).ok()?;
        let mut parts:Vec<Vec<u8>>=vec![];
        let mut lazy=String::new();
        for m in tags.captures_iter(&self.html){
            if let Some(names)=lazy::views(&m[1]){
                lazy.push_str(&format!(r#"<meta name="hub-view" data-src="{}?v={}" content="{names}">"#,&m[1],page.revision));
                continue
            }
            let src=&page.assets.get(&m[1])?.body;
            if parts.last().is_none_or(|part|part.len()+src.len()>900_000){parts.push(Vec::new())}
            let part=parts.last_mut()?;
            part.extend_from_slice(src);
            if js{part.extend_from_slice(b"\n;")}
            part.push(b'\n');
        }
        let mut markup=String::new();
        for (i,bytes) in parts.into_iter().enumerate(){
            let ext=if js{"js"}else{"css"};
            let url=format!("/hub-bundle-{i}.{ext}");
            let mime=if js{"text/javascript; charset=utf-8"}else{"text/css; charset=utf-8"};
            let mut file=Asset::new(bytes,mime);
            let scope=if remote{"relay"}else{"local"};
            file.slot=Some(format!("{scope}-{i}.{ext}.pack"));
            self.assets.insert(url.clone(),file);
            let src=format!("{url}?v={}",page.revision);
            markup.push_str(&if js{format!(r#"<script defer src="{src}"></script>"#)}
                else{format!(r#"<link rel="stylesheet" href="{src}">"#)});
        }
        if js{
            self.html=self.html.replacen("<head>",&format!(r#"<head><meta name="hub-bundle">{lazy}"#),1);
        }
        let mut first=Some(markup);
        self.html=tags.replace_all(&self.html,|_:&regex::Captures|first.take().unwrap_or_default()).into_owned();
        Some(())
    }
}
