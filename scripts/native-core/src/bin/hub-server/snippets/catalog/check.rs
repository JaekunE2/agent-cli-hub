use super::*;
use sha2::{Digest,Sha256};
pub(super) mod snapshot;
mod batch;
mod evaluate;
mod report;
const OFFLINE:Fail=(Code::SERVICE_UNAVAILABLE,"로컬 SkillEvaluator를 사용할 수 없습니다. 기존 오프라인 설치를 확인하세요.");
const BUSY:Fail=(Code::CONFLICT,"다른 검사 중입니다.");
const LARGE:Fail=(Code::BAD_REQUEST,"링크나 대용량 항목이 포함된 스킬은 검사할 수 없습니다.");
static RUN:Mutex<()>=Mutex::new(());
fn hash(t:&str)->String{crate::hex(&Sha256::digest(t.as_bytes()))}
fn folder(root:&Path)->PathBuf{PathBuf::from("data/skill-checks").join(hash(&root.to_string_lossy()))}
fn enabled(root:&Path,n:&str)->R<bool>{
    let (_,m)=object(root.join("manifest.json"))?;
    Ok(vault()?==root&&m["skills"][n]["enabled"]!=false)
}
pub fn run(batch:bool,post:bool,b:&V)->R<V>{
    let root=vault()?;
    if batch{return batch::job(root,post)}
    let _run=RUN.try_lock().map_err(|_|BUSY)?;
    let n=name(b)?;
    if !enabled(&root,n)?{return Err((Code::BAD_REQUEST,"활성 스킬만 검사할 수 있습니다."))}
    let draft=match b.get("content"){
        None=>None,Some(v)=>Some(v.as_str().filter(|s|!s.trim().is_empty()&&s.chars().count()<=250000).ok_or(BAD)?),
    };
    let row=one(&root,Path::new(n),draft,b["security"]==true,false)?;
    Ok(json!({"ok":true,"check":row["check"]}))
}
fn one(root:&Path,id:&Path,draft:Option<&str>,security:bool,reuse:bool)->R<V>{
    let cache=folder(root).join(format!("{}.json",hash(&format!("1.5.0-basic-v2:{}",id.to_string_lossy()))));
    let v=snapshot::get(&root.join("skills").join(id),draft.is_some())?;
    if reuse{
        if let Ok(Some(mut row))=File::open(&cache)?.read(){
            if row["hash"]==v.hash&&row["check"].is_object(){
                row["skipped"]=json!(true);
                return Ok(row)
            }
        }
    }
    let check=evaluate::run(id,&v,draft,security)?;
    let done=matches!(s(&check,"status"),"passed"|"failed")&&check["missing"]==json!([]);
    let row=json!({"hash":v.hash,"check":check,"at":crate::usage::millis()});
    if done && !security && draft.is_none(){File::open(cache)?.save(&row)?}
    Ok(row)
}
