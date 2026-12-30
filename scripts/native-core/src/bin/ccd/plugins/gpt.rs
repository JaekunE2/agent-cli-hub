use super::*;
use crate::llm::store;
use std::io::{Write,Seek};
mod profile;
mod local;
const ACCOUNT:&str="등록된 Codex 계정 하나를 선택하세요.";
const INVALID:&str="읽기 전용 Codex 실행 옵션을 확인하세요.";
pub(crate) fn run(a:&Args)->Result<()>{
    if !matches!(a.get("via"),""|"local"){
        return Err("이 설치본에는 외부 GPT 전송 플러그인이 없습니다. --via local을 사용하세요.".into())
    }
    if a.has("account")&&a.get("account").trim().is_empty(){return Err(ACCOUNT.into())}
    let prompt=crate::llm::prompt(a,1)?;
    let root=store::root()?;
    let settings=profile::settings(&root)?;
    let cfg=&settings["gpt"];
    let model=a.or("model",text(&cfg["model"]));
    if model.len()>120||model.starts_with('-')||
        !model.bytes().all(|v|v.is_ascii_alphanumeric()||b"-_./:".contains(&v)){return Err(INVALID.into())}
    let dir=a.cwd()?;
    store::directory(&dir)?;
    let tmp=tempfile::tempdir().map_err(|_|INVALID)?;
    let mut images=vec![];
    if a.has("image"){
        for (idx,name) in a.need("image")?.split(',').map(str::trim).enumerate(){
            if idx>=8{return Err(INVALID.into())}
            let bytes=store::attachment(name,8*1024*1024)?;
            let ext=if bytes.starts_with(b"\x89PNG\r\n\x1a\n"){"png"}else if bytes.starts_with(b"\xff\xd8\xff"){"jpg"}
                else if bytes.starts_with(b"RIFF")&&bytes.get(8..12)==Some(b"WEBP"){"webp"}else{return Err(INVALID.into())};
            let path=tmp.path().join(format!("image-{idx}.{ext}"));
            std::fs::write(&path,bytes).map_err(|_|INVALID)?;
            images.push(path)
        }
    }
    if a.has("dry"){
        print(&json!({"agent":"codex","model":model,"sandbox":"read-only","ephemeral":true,
            "images":images.len(),"explicitAccount":a.has("account"),"inputBytes":prompt.len(),"attempts":1}));
        return Ok(())
    }
    let home=profile::home(&root,&settings,a.get("account"))?;
    let out=tmp.path().join("answer.txt");
    let mut input=tempfile::tempfile().map_err(|_|INVALID)?;
    input.write_all(prompt.as_bytes()).and_then(|_|input.rewind()).map_err(|_|INVALID)?;
    let reply=local::execute(cfg,model,home,&dir,&images,input,&out)?;
    if a.has("verbose"){eprintln!("읽기 전용 Codex 응답을 받았습니다.")}
    output(a,&json!({"reply":reply}),&reply);
    Ok(())
}
