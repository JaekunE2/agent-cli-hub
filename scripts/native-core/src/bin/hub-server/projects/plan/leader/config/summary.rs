use super::*;
fn fixed(s:&str)->String{crate::web::locale::fixed_label(s).unwrap_or_else(||s.to_owned())}
fn label(t:&V)->Option<(&'static str,String)>{
    let account=text(&t["account"]);
    let (key,value)=match text(&t["agent"]){
        "local"=>{
            let list=crate::local_llm::registry::servers().ok()?;
            let server=list.iter().find(|v|v["id"]==t["serverId"]&&rows(&v["models"]).contains(&t["model"]))?;
            let name=text(&server["label"]).trim();
            let name=if name.is_empty()||name.contains("://")||name.contains('\\')||name.starts_with('/')||
                name.chars().any(char::is_control){fixed("등록된 서버")}else{clean(name,"")};
            ("serverLabel",name)
        }
        "claude-api"=>("accountLabel",fixed("Hub API 키")),
        "cursor" if !account.is_empty()=>return None,
        "agy" if crate::projects::options::login::matches("agy",account)=>("accountLabel",fixed("현재 AGY Swap 로그인")),
        _ if account.is_empty()=>("accountLabel",fixed("CLI 로그인")),
        _=>{
            let registry=crate::store::accounts::candidates().ok()?;
            let a=registry.iter().find(|v|v["id"]==account&&v["agent"]==t["agent"])?;
            ("accountLabel",text(&a["label"]).to_owned())
        }
    };
    Some((key,value))
}
pub(super) fn check(t:&V)->Result<()>{
    if !settings::tier::supported(t){return Err(fail(StatusCode::BAD_REQUEST,"선택한 모델에서 Fast 모드를 지원하지 않습니다."))}
    if label(t).is_none(){return Err(fail(StatusCode::BAD_REQUEST,"등록한 계정 또는 모델 서버를 확인하세요."))}
    Ok(())
}
pub(super) fn make(t:&V,relay:bool)->V{
    let mut v=view::pick(t,"agent model effort serviceTier");
    if !relay{
        if let Some((k,name))=label(t){v[k]=json!(name)}
    }
    v
}
pub(super) fn cursor()->bool{
    static CACHE:Mutex<Option<(i64,bool)>>=Mutex::new(None);
    let Ok(mut cache)=CACHE.lock()else{return false};
    let now=crate::usage::millis();
    if let Some((at,enabled))=*cache{if (0..60000).contains(&(now-at)){return enabled}}
    let enabled=crate::store::link::resolve("cursor",json!([])).is_ok_and(|v|rows(&v["args"]).is_empty());
    *cache=Some((now,enabled));
    enabled
}
