use super::*;
mod location;
pub(super) fn hub_root()->Result<PathBuf>{
    if let Some(root)=env::var_os("HUB_DIR").map(PathBuf::from){
        return root.is_absolute().then_some(root).ok_or("HUB_DIR must be absolute".into())
    }
    let exe=env::current_exe().map_err(|e|e.to_string())?;
    let folder=exe.parent().ok_or("Missing executable directory")?;
    if folder.file_name().is_some_and(|n|n.eq_ignore_ascii_case("runtime")){
        return Ok(folder.with_file_name("hub"))
    }
    if let Some(target)=folder.parent().filter(|p|p.ends_with("dist/native-target")){
        return Ok(target.parent().unwrap().with_file_name("hub"))
    }
    Ok(folder.to_owned())
}
#[path="../hub-server/redaction.rs"]
mod redact;
#[derive(Clone)]
pub struct Client{
    base:String,token:String,http:reqwest::Client,pub term:String,
}
pub(crate) struct HudError{
    pub(crate) transient:bool,
    pub(crate) message:String,
}
impl Client{
    pub fn open()->Result<Self>{
        let (base,token,term)=location::resolve()?;
        let http=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(5)).timeout(Duration::from_secs(600))
            .build().map_err(|_|"Hub 연결을 준비하지 못했습니다.")?;
        Ok(Self{base,token,http,term})
    }
    pub(crate) fn local_primary(&self)->bool{self.base=="http://127.0.0.1:7777"}
    pub(crate) fn sanitized(&self,s:&str)->String{redact::clean(s,&self.token)}
    pub(crate) fn pickle_phone(&self,m:&str,path:&str)->Result<reqwest::RequestBuilder>{
        let safe=path.split('?').next().unwrap_or("");
        if !self.base.strip_prefix("http://127.0.0.1:").is_some_and(|n|n.parse::<u16>().is_ok())||
            !matches!(m,"GET"|"POST"|"DELETE")||path.len()>2048||path.contains(['#','\\'])||
            safe.contains('%')||safe.split('/').any(|x|matches!(x,""|"."|"..")){return Err("기기 요청 주소를 확인하세요.".into())}
        let url=format!("{}/api/plugins/pickle/android/{path}",self.base);
        Ok(self.http.request(m.parse().map_err(|_|"기기 요청 형식을 확인하세요.")?,url).header("x-token",&self.token))
    }
    pub(crate) fn drive_file(&self,drive:&str,path:&str,upload:bool)->reqwest::RequestBuilder{
        let url=format!("{}/api/netdrive/file",self.base);
        let request=if upload{self.http.put(&url)}else{self.http.get(&url)};
        request.header("x-token",&self.token).query(&[("d",drive),("path",path)])
    }
    pub async fn get(&self,path:&str)->Result<V>{self.send("GET",path,V::Null).await}
    pub(crate) async fn get_hud(&self,path:&str,timeout:Duration)->std::result::Result<V,HudError>{
        if !path.starts_with("/api/"){return Err(HudError{transient:false,message:"잘못된 Hub 경로입니다.".into()})}
        let uri=format!("{}{path}",self.base);
        let mut r=self.http.get(uri).header("x-token",&self.token).timeout(timeout).send().await
            .map_err(|e|HudError{transient:e.is_timeout()||e.is_connect()||e.is_request(),
                message:"Hub 응답을 받지 못했습니다. 연결과 처리 내역을 확인하세요.".into()})?;
        let code=r.status();
        if code.as_u16()==401{return Err(HudError{transient:false,message:"Hub 인증 정보를 확인하세요.".into()})}
        if matches!(code.as_u16(),502|503|504){
            return Err(HudError{transient:true,message:format!("Hub 요청 실패 ({code})")})
        }
        let mut bytes=Vec::new();
        while let Some(chunk)=r.chunk().await.map_err(|e|HudError{
            transient:e.is_timeout()||e.is_body()||e.is_decode(),
            message:"Hub 응답이 끊겼습니다.".into()
        })?{
            if bytes.len()+chunk.len()>32*1024*1024{
                return Err(HudError{transient:false,message:"Hub 응답이 너무 큽니다.".into()})
            }
            bytes.extend_from_slice(&chunk)
        }
        let v:V=serde_json::from_slice(&bytes).map_err(|_|HudError{transient:false,message:format!("Hub 응답 형식 오류 ({code})")})?;
        if !code.is_success()||v["ok"]==false||!text(&v["error"]).is_empty(){
            let msg=text(&v["error"]);
            let safe=if msg.is_empty(){format!("Hub 요청 실패 ({code})")}
                else{msg.replace(&self.token,"…").chars().filter(|c|!c.is_control()).take(360).collect()};
            return Err(HudError{transient:false,message:safe})
        }
        Ok(v)
    }
    pub async fn post(&self,path:&str,b:V)->Result<V>{self.send("POST",path,b).await}
    pub async fn send(&self,method:&str,path:&str,b:V)->Result<V>{
        if !path.starts_with("/api/"){return Err("잘못된 Hub 경로입니다.".into())}
        let uri=format!("{}{path}",self.base);
        let method=method.parse().map_err(|_|"지원되지 않는 요청입니다.")?;
        let mut req=self.http.request(method,uri).header("x-token",&self.token);
        if !b.is_null(){req=req.json(&b)}
        let mut r=req.send().await.map_err(|_|"Hub 응답을 받지 못했습니다. 연결과 처리 내역을 확인하세요.")?;
        let code=r.status();
        if code.as_u16()==401{return Err("Hub 인증 정보를 확인하세요.".into())}
        let mut bytes=Vec::new();
        while let Some(chunk)=r.chunk().await.map_err(|_|"Hub 응답이 끊겼습니다.")?{
            if bytes.len()+chunk.len()>32*1024*1024{return Err("Hub 응답이 너무 큽니다.".into())}
            bytes.extend_from_slice(&chunk)
        }
        let v:V=serde_json::from_slice(&bytes).map_err(|_|format!("Hub 응답 형식 오류 ({code})"))?;
        if !code.is_success()||v["ok"]==false||!text(&v["error"]).is_empty(){
            let msg=text(&v["error"]);
            if msg.is_empty(){return Err(format!("Hub 요청 실패 ({code})"))}
            let safe=msg.replace(&self.token,"…").chars().filter(|c|!c.is_control()).take(360).collect();
            return Err(safe)
        }
        Ok(v)
    }
}
