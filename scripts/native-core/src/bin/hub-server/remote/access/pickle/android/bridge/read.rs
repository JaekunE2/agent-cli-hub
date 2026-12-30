use super::*;
impl Bridge{
    pub(in super::super) async fn ui(&self)->Result<V>{
        let info=self.get("info").await?;
        let mut screen=self.get("ui").await?;
        if !screen.is_object(){return Err(FAILED)}
        for k in ["foreground","w","h"]{screen[k]=info[k].clone()}
        guard::screen(&screen)?;
        Ok(screen)
    }
    pub(in super::super) async fn snapshot(&self,op:&str,q:&HashMap<String,String>)->Result<Vec<u8>>{
        let before=self.ui().await?;
        if !matches!(op,"screen.jpg"|"screen.png"){return Err(INVALID)}
        let mut fields=vec![];
        for (k,v) in q{
            let good=match k.as_str(){
                "w"=>v.parse::<u32>().is_ok_and(|x|(120..=2160).contains(&x)),
                "q"=>v.parse::<u8>().is_ok_and(|x|(1..=100).contains(&x)),
                "crop"=>v.split(',').count()==4&&v.split(',').all(|n|n.parse::<u16>().is_ok()),
                _=>false
            };
            if !good{return Err(INVALID)}
            fields.push((k,v))
        }
        let raw=self.bytes(self.req(op,Method::GET)?.query(&fields)).await?;
        if raw.len()<500||!(if op=="screen.jpg"{raw.starts_with(&[255,216,255])}else{raw.starts_with(b"\x89PNG\r\n\x1a\n")}){return Err(FAILED)}
        if before["foreground"]!=self.ui().await?["foreground"]{return Err(COLLISION)}
        Ok(raw)
    }
    pub(in super::super) async fn status(&self,op:&str)->Result<V>{
        if !matches!(op,"info"|"apps"|"jobs"|"routines"){return Err(DENY)}
        if self.remote&&matches!(op,"apps"|"routines"){return Err(DENY)}
        let v=self.get(op).await?;
        if op=="info"{return Ok(json!({"w":v["w"],"h":v["h"],"foreground":v["foreground"]}))}
        if op=="jobs"{return Ok(json!({"busy":!v["busy"].is_null()&&v["busy"]!=false,"count":rows(&v["jobs"]).len()}))}
        if self.remote{return Err(DENY)}
        Ok(v)
    }
}
