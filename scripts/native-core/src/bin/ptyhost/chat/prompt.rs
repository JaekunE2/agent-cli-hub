use super::*;

// Only the terminal host knows which CLI and path syntax the current generation uses.
pub(super) fn select(meta:&V,b:&mut V){
    if !b["_prompt"].is_string(){return}
    if !matches!(meta["agent"].as_str(),Some("codex"|"agy")){
        b["_prompt"]=V::Null;
        return
    }
    let cmd=meta["cmd"].as_str().unwrap_or("").rsplit(['\\','/']).next().unwrap_or("");
    if !matches!(cmd.to_ascii_lowercase().as_str(),"wsl.exe"|"wsl"){return}
    let Some((head,tail))=b["_prompt"].as_str().and_then(|s|s.split_once('"'))else{return};
    let Some((path,end))=tail.split_once('"')else{return};
    if path.as_bytes().get(1)==Some(&b':')&&path.as_bytes()[0].is_ascii_alphabetic()
        &&matches!(path.as_bytes().get(2),Some(b'\\'|b'/')){
        b["_prompt"]=json!(format!("{head}\"/mnt/{}/{}\"{end}",path[..1].to_ascii_lowercase(),path[3..].replace('\\',"/")));
    }
}
pub(super) fn body(b:&V)->&str{
    b["_prompt"].as_str().or_else(||b["text"].as_str()).unwrap_or("")
}
