use super::*;
impl Usage{
    pub async fn accounts(&self,body:Option<V>)->(u16,V){
        let url=format!("{}/api/accounts",self.base);
        let write=body.is_some();
        let req=match body{
            None=>self.http.get(url),
            Some(b) if b["action"]=="delete"=>{
                let id=b["id"].as_str().unwrap_or_default();
                if id.is_empty()||!id.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'-'|b'_')){
                    return (400,json!({"error":"invalid account id"}))
                }
                self.http.delete(format!("{url}/{id}"))
            }
            Some(b) if b["account"].is_object()=>self.http.post(url).json(&b["account"]),
            _=>return (400,json!({"error":"missing account"}))
        };
        let req=if write{req.header("x-dashboard","1")}else{req};
        let result=response(req.timeout(Duration::from_secs(if write{15}else{10}))).await;
        if write{self.invalidate()}
        match result{
            Ok((code @ 200..=299,v)) if write=>{
                if v["ok"]==true{(code,json!({"ok":true}))}
                else{(code,sanitize::account(&v))}
            }
            Ok((200,v)) if v["accounts"].is_array()&&v["detected"].is_array()=>{
                let mut data=json!({"autoDetect":v["autoDetect"]==true});
                for k in ["accounts","detected"]{
                    data[k]=V::Array(v[k].as_array().unwrap().iter().map(sanitize::account).collect())
                }
                (200,data)
            }
            Ok((code @ 400..=599,_))=>(code,json!({"error":format!("Usage account request failed ({code})")})),
            _=>(502,json!({"error":"AI usage dashboard unavailable"}))
        }
    }
}
