use super::*;
use crate::library::files as checked;
mod save;
mod stt;
pub(super) use stt::{start as speech,expand};
pub(super) fn speech_mode(cfg:&V)->&'static str{stt::mode(cfg)}
mod one;
pub(super) use one::one;
mod range;
mod upload;
mod form;
pub(super) use save::{attach,store};
pub(super) use range::send;
pub(super) use upload::local_upload;
pub(in crate::remote::access) use upload::public_upload;
const MAX:usize=50*1024*1024;
const FULL:Error=(Code::PAYLOAD_TOO_LARGE,"첨부 파일은 50MB 이하만 사용할 수 있습니다.");
fn root()->Result<PathBuf>{Ok(std::env::current_dir().map_err(|_|IO)?.join(root_path()?))}
fn filelist()->Result<V>{
    let mut v=data("files.json")?;
    if v.get("items").is_none(){v["items"]=json!([])}
    if !v["items"].is_array(){return Err(IO)}
    Ok(v)
}
fn get<'a>(v:&'a V,id:&str)->Result<&'a V>{
    let n=id.trim().trim_start_matches('@').trim_start_matches(['f','F']);
    if n.is_empty()||!n.bytes().all(|x|x.is_ascii_digit()){return Err(INVALID)}
    let id=format!("F{n}");
    rows(&v["items"]).iter().find(|x|x["id"]==id).ok_or(ABSENT)
}
fn view(f:&V,base:Option<&str>)->V{
    let id=text(&f["id"]);
    let mut v=json!({"id":id,"mention":format!("@{id}"),"name":f["name"],"kind":f["kind"],
        "size":f["size"],"at":f["at"],"from":if f["by"]=="pickle"{"pickle"}else{"user"}});
    for k in ["task","note"]{if f[k].is_string(){v[k]=f[k].clone()}}
    if let Some(url)=base{v["url"]=format!("{url}/f/{id}").into()}
    else{v["path"]=f["path"].clone()}
    if let Some(status)=f["transcript"]["status"].as_str(){
        v["transcript"]=status.into();
        if status=="failed"{v["transcript_error"]="음성 변환 실패".into()}
        if status=="done"{
            if let Some(url)=base{v["transcript_url"]=format!("{url}/f/{id}/transcript").into()}
            else{v["transcriptPath"]=f["transcript"]["path"].clone()}
        }
    }
    v
}
pub(super) fn list(base:Option<&str>,task:Option<&V>)->Result<Vec<V>>{
    let files=filelist()?;
    let ids=task.map(|t|{
        let s=t.to_string();
        let re=regex::Regex::new(r"(?i)@F(\d+)\b").unwrap();
        re.captures_iter(&s).map(|c|format!("F{}",&c[1])).collect::<std::collections::HashSet<_>>()
    });
    Ok(rows(&files["items"]).iter().rev().filter(|f|ids.as_ref().is_none_or(|s|s.contains(text(&f["id"]))))
        .take(300).map(|f|view(f,base)).collect())
}
