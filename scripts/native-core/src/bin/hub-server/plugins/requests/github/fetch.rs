use super::*;
pub(super) struct Client{
    pub(super) base:String,
    token:Option<String>
}
impl Client{
    pub(super) async fn open(opt:&V,manual:bool)->Self{
        let base=format!("https://api.github.com/repos/{}/issues",text(&opt["repo"]));
        let token=if manual{crate::store::github_token().await}else{None};
        Self{base,token}
    }
    pub(super) async fn call(&self,op:&str,path:&str,body:Option<V>)->Result<V>{
        let http=crate::relay::http_client().ok_or(ERROR)?;
        let url=format!("{}{path}",self.base);
        let mut req=match op{
            "GET"=>http.get(url),
            "PATCH"=>http.patch(url),
            "POST"=>http.post(url),
            _=>return Err(BAD)
        }.header("User-Agent","agent-cli-hub-requests").header("Accept","application/vnd.github+json");
        if let Some(key)=&self.token{req=req.bearer_auth(key)}
        else if body.is_some(){return Err(DENIED)}
        if let Some(payload)=body{req=req.json(&payload)}
        let mut res=req.send().await.map_err(|_|ERROR)?;
        if !res.status().is_success(){return Err(ERROR)}
        if op!="GET"{return Ok(V::Null)}
        let mut raw=Vec::new();
        while let Some(b)=res.chunk().await.map_err(|_|ERROR)?{
            if raw.len()+b.len()>4*1024*1024{return Err(ERROR)}
            raw.extend_from_slice(&b);
        }
        let rows:V=serde_json::from_slice(&raw).map_err(|_|ERROR)?;
        if !rows.is_array(){return Err(ERROR)}
        Ok(rows)
    }
}
