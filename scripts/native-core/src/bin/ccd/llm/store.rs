use super::*;
mod disk;
mod tools;
pub(super) use tools::{manage as tools,catalog,approved};
pub(super) use disk::{safe_file,pinned};
pub(crate) use disk::{directory,read,save};
const BAD:&str="지정한 파일 경로 또는 크기를 확인하세요.";

pub(crate) fn root()->Result<PathBuf>{
    if let Some(value)=env::var_os("HUB_DIR"){
        let path=PathBuf::from(value);
        if !path.is_absolute(){return Err(BAD.into())}
        return Ok(path)
    }
    let exe=env::current_exe().map_err(|_|BAD)?;
    let dir=exe.parent().ok_or(BAD)?;
    if dir.file_name().is_some_and(|n|n.eq_ignore_ascii_case("runtime")){
        return Ok(dir.parent().ok_or(BAD)?.join("hub"))
    }
    Ok(dir.to_owned())
}

pub(super) fn config(root:&Path)->Result<V>{
    let Some(data)=read(&root.join("config.json"),2*1024*1024)?else{return Ok(V::Null)};
    let v:V=serde_json::from_slice(&data).map_err(|_|"Hub 설정 형식을 확인하세요.")?;
    Ok(v["llm"].clone())
}

pub(crate) fn attachment(name:&str,limit:usize)->Result<Vec<u8>>{
    let lower=name.to_lowercase();
    if name.is_empty()||name.chars().any(char::is_control)||
        ["password","secret","credential","id_rsa","id_ed25519",".token",".env",".pem",".pfx",".key",".p12"]
            .iter().any(|s|lower.contains(*s)){return Err(BAD.into())}
    let path=std::path::absolute(name).map_err(|_|BAD)?;
    if path.file_name().is_some_and(|n|n.eq_ignore_ascii_case("config.json")){return Err(BAD.into())}
    read(&path,limit)?.ok_or_else(||BAD.into())
}

pub(super) fn instructions(root:&Path)->Result<String>{
    let data=read(&root.join("llm-rules.md"),65536)?.unwrap_or_default();
    String::from_utf8(data).map_err(|_|BAD.into())
}
pub(super) fn rules(a:&Args,dir:&Path)->Result<()>{
    let path=dir.join("llm-rules.md");
    match a.pos(2){
        ""|"show"=>(),
        "edit" if a.words.len()>3=>{
            let value=format!("{}\n",a.words[3..].join(" ").replace("\\n","\n").trim());
            if value.len()>65536||value.contains('\0'){return Err(BAD.into())}
            let prior=read(&path,65536)?;
            disk::save(&path,prior.as_deref(),value.as_bytes())?;
        }
        _=>return Err("ccd llm rules [show | edit \"내용\"]".into()),
    }
    let value=output::clean(&instructions(dir)?);
    crate::output(a,&json!({"rules":value}),if value.trim().is_empty(){"등록된 규칙이 없습니다."}else{value.trim_end()});
    Ok(())
}
