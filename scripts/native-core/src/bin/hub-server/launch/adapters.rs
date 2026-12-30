use super::*;
use std::sync::Mutex;
mod local;
type Params=HashMap<String,String>;
#[cfg(test)]mod tests;
const BUILTINS:[(&str,&str,&str,&str);4]=[
    ("claude","Claude Code","Claude","claude"),("codex","Codex CLI","Codex","codex"),
    ("agy","Antigravity CLI","AGY","agy"),("cursor","Cursor Agent","Cursor","cursor-agent"),
];
static REGISTRY:Mutex<Option<V>>=Mutex::new(None);
fn builtin()->Vec<V>{
    BUILTINS.into_iter().map(|(id,label,short,name)|{
        let flags=id!="cursor";
        json!({"id":id,"label":label,"shortLabel":short,"builtin":true,
            "commandNames":[name,format!("{name}.exe"),format!("{name}.cmd")],
            "capabilities":{"resume":flags,"fork":id=="claude","modelFlag":flags,"effortFlag":flags,
                "skipPermissions":flags,"usageQuota":flags,"bracketedPaste":true}})
    }).collect()
}
fn base(name:&str)->String{
    name.rsplit(['\\','/']).next().unwrap_or("").to_ascii_lowercase()
}
pub(super) fn command(name:&str,args:&[V])->String{
    match base(name).as_str(){
        "cmd.exe"=>args.windows(2).find(|v|text(&v[0]).eq_ignore_ascii_case("/c"))
            .map(|a|base(text(&a[1]))).unwrap_or_default(),
        "wsl.exe" if args.iter().any(|s|s=="codex")=>"codex".into(),
        value=>value.to_owned()
    }
}
pub(super) fn matches(kind:&str,request:&V)->bool{
    let name=command(text(&request["cmd"]),request["args"].as_array().map_or(&[],Vec::as_slice));
    let stem=name.strip_suffix(".exe").or_else(||name.strip_suffix(".cmd")).unwrap_or(&name);
    BUILTINS.iter().any(|(id,_,_,cmd)|*id==kind&&*cmd==stem)
}
async fn view(headers:HeaderMap,q:Params,reload:bool)->Reply{
    if !super::local(&headers){return forbidden()}
    let snapshot=spawn_blocking(move||{
        let mut cache=REGISTRY.lock().ok()?;
        if reload||cache.is_none(){*cache=Some(local::load()?)}
        let mut response=cache.clone()?;
        if !reload{response.as_object_mut()?.remove("loaded");}
        if let Some(cmd)=q.get("command"){
            let name=base(cmd);
            response["matched"]=response["adapters"].as_array()?.iter().find(|a|a["commandNames"].as_array()
                .is_some_and(|names|names.iter().any(|v|v==&name))).map(|a|a["id"].clone()).unwrap_or_default()
        }
        Some((StatusCode::OK,Json(response)))
    }).await;
    snapshot.ok().flatten().unwrap_or_else(||error("ADAPTER_CONFIG","로컬 CLI 어댑터 폴더를 확인하세요."))
}
pub async fn list(headers:HeaderMap,Query(q):Query<Params>)->Reply{view(headers,q,false).await}
pub async fn reload(headers:HeaderMap)->Reply{view(headers,Params::new(),true).await}

