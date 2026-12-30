use super::*;
use base64::{Engine,engine::general_purpose::STANDARD};
const CSP:&str="default-src 'none'; img-src 'self' data:; media-src 'self' data:; font-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; worker-src 'none'";
impl Browser{
    pub(super) fn note(&mut self,value:&str){
        if (self.assets.is_some()||self.secret.is_some())&&self.incidents.len()<32&&!self.incidents.iter().any(|s|s==value){
            self.incidents.push(value.into())
        }
    }
    pub(super) async fn deliver(&mut self,p:&V)->Result<()>{
        let start=std::time::Instant::now();
        self.activity+=1;
        let req=&p["request"];
        let url=req["url"].as_str().unwrap_or("");
        let id=&p["requestId"];
        let path=url.strip_prefix(&self.origin).and_then(|s|s.strip_prefix('/'));
        let api=path.is_some()&&matches!(p["resourceType"].as_str(),Some("XHR"|"Fetch"));
        let mut outcome=|status:V|{
            if !api{return}
            if self.network.len()>=32{self.network.remove(0);}
            let method=match req["method"].as_str(){
                Some(m@("GET"|"POST"|"PATCH"|"HEAD"|"DELETE"|"PUT"|"OPTIONS"))=>m,_=>"HTTP"
            };
            self.network.push(json!({"step":self.step,"status":status,"method":method,"ms":start.elapsed().as_millis()}));
        };
        let Some(path)=path.filter(|_|req["method"]=="GET") else{
            outcome(json!("failed"));
            self.note("외부 요청 차단");
            self.send(true,"Fetch.failRequest",json!({"requestId":id,"errorReason":"BlockedByClient"})).await?;
            return Ok(())
        };
        let path=path.split(['?','#']).next().unwrap_or("").to_owned();
        let load=self.assets.as_ref().ok_or(ERROR)?.clone();
        let copy=path.clone();
        let file=tokio::task::spawn_blocking(move||load(&copy)).await.map_err(|_|ERROR)?;
        let status=if file.is_some(){200}else{404};
        let (ty,data)=file.unwrap_or(("text/plain",vec![]));
        outcome(json!(status));
        if status>=400&&path!="favicon.ico"{
            let rtype=wire::resource_type_label(p["resourceType"].as_str());
            let loc=wire::format_source(&format!("{}/{path}",self.origin),&self.origin,1,0);
            let loc=loc.strip_suffix(":1").unwrap_or(&loc);
            let msg=format!("HTTP {status} · {rtype}{loc}");
            self.note(&msg);
        }
        let headers=[("Content-Type",ty),("Cache-Control","no-store"),("Content-Security-Policy",CSP),
            ("X-Content-Type-Options","nosniff"),("Referrer-Policy","no-referrer")].map(|(k,v)|json!({"name":k,"value":v}));
        self.send(true,"Fetch.fulfillRequest",json!({"requestId":id,"responseCode":status,
            "responseHeaders":headers,"body":STANDARD.encode(data)})).await?;
        Ok(())
    }
}
