use super::*;
pub(super) fn apply(action:&str,b:&V,terms:&V,port:u16)->Result<V>{
    let id=text(&b["id"]);
    match action{
        "save"|"delete"=>{
            if !terms.is_array(){return Err(IO)}
            if !id.is_empty()&&!registry::id(id){return Err(BAD)}
            let jobs=state(port)?;
            if !id.is_empty()&&rows(&jobs["tickets"]).iter().any(|t|matches!(text(&t["status"]),"granted"|"waiting")&&
                text(&t["gpu"]).split(':').next()==Some(id)){
                return Err((Code::CONFLICT,"대기 중이거나 실행 중인 GPU 작업이 있습니다."))
            }
            let mut saved=registry::write(b,rows(terms))?;
            if action=="save"&&b["probe"]!=false{
                let r=probe::run(text(&saved["id"]),true)?;
                saved["reachable"]=r["ok"].clone();
                saved["error"]=r["error"].clone();
                saved["errorCode"]=r["errorCode"].clone();
            }
            Ok(saved)
        }
        "probe"=>{
            let mut r=probe::run(id,b["force"]==true||b["action"]=="probe")?;
            if b["action"]=="probe"{r["reachable"]=r["ok"].clone();r["ok"]=true.into()}
            Ok(r)
        }
        "install"=>{
            let s=servers::find(id)?;
            if s["remoteCliEnabled"]==false{return Err(NO)}
            registry::validate::server(&s)?;
            let pkg=match text(&b["cli"]){
                "claude"=>"@anthropic-ai/claude-code",
                "codex"=>"@openai/codex",
                _=>return Err(BAD)
            };
            let install=format!("{}; command -v npm >/dev/null && mkdir -p \"$HOME/.local/hub-bin\" && npm install --no-audit --no-fund --prefix \"$HOME/.local/hub-bin\" {pkg}",probe::path(&s));
            ssh::execute(&s,&install,120)?;
            let report=probe::run(id,true)?;
            if text(&report["clis"][text(&b["cli"])]).is_empty(){return Err(IO)}
            Ok(json!({"ok":true,"cli":b["cli"],"installedPath":report["clis"][text(&b["cli"])],"probe":report}))
        }
        _=>Err(BAD)
    }
}
