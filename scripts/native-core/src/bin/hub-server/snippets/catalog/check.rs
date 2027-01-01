use super::*;
use sha2::{Digest,Sha256};
pub(super) mod snapshot;
pub(super) mod env;
mod local;
mod api;
mod creator;
mod merged;
mod options;
mod material;
mod review;
mod autofix;
pub use review::review;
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
fn skill_id(b:&V)->R<(String,PathBuf)>{
    let raw=s(b,"name").trim();
    if raw.is_empty()||raw.contains('\\')||raw.starts_with('/')||raw.ends_with('/'){return Err(BAD)}
    let segs:Vec<&str>=raw.split('/').collect();
    if segs.is_empty()||segs.len()>7||!segs.iter().all(|seg|valid(seg)){return Err(BAD)}
    let mut id=PathBuf::new();
    for seg in &segs{id.push(seg)}
    Ok((segs[0].to_owned(),id))
}
pub fn env_info()->R<V>{
    let root=vault()?;
    Ok(env::probe(&root))
}
pub fn set_config(b:&V)->R<V>{
    let root=vault()?;
    env::save_config(&root,b)
}
pub fn run(batch:bool,post:bool,b:&V)->R<V>{
    let root=vault()?;
    if batch{return batch::job(root,post)}
    let _run=RUN.try_lock().map_err(|_|BUSY)?;
    let (group,id)=skill_id(b)?;
    if !enabled(&root,&group)?{return Err((Code::BAD_REQUEST,"활성 스킬만 검사할 수 있습니다."))}
    let draft=match b.get("content"){
        None=>None,Some(v)=>Some(v.as_str().filter(|s|!s.trim().is_empty()&&s.chars().count()<=250000).ok_or(BAD)?),
    };
    let probe=env::probe(&root);
    let configured=s(&probe,"runner");
    let ready=probe["skillevaluatorReady"]==true;
    let runner=if configured=="merged"{"merged"}else if configured=="creator"{"creator"}else if configured=="skillevaluator"{
        if !ready{return Err((Code::SERVICE_UNAVAILABLE,"SkillEvaluator(uvx)가 준비되지 않았습니다. `npm --prefix hub run skill:setup`을 실행하거나 '자동'/'로컬 정적 규칙'을 선택하세요."))}
        "skillevaluator"
    }else if configured=="auto"&&ready{
        "skillevaluator"
    }else{
        "local"
    };
    let fallback_reason=if configured=="auto"&&!ready{s(&probe,"reason")}else{""};
    let skill_root=root.join("skills");
    let has_root_md=draft.is_some()||crate::settings::check(&skill_root.join(&id).join("SKILL.md"),false).unwrap_or(false);
    let mut check=if has_root_md{
        one(&root,&id,draft,b["security"]==true,false,runner,&probe["rules"])?["check"].clone()
    }else{
        let mut left=512;
        let mut targets=vec![];
        snapshot::targets(&skill_root,&id,&mut left,&mut targets)?;
        if targets.is_empty(){return Err(MISS)}
        if targets.len()==1{
            one(&root,&targets[0],None,b["security"]==true,false,runner,&probe["rules"])?["check"].clone()
        }else{
            aggregate(&root,&targets,b["security"]==true,runner,&probe["rules"])?
        }
    };
    if !fallback_reason.is_empty()&&check.is_object(){check["fallbackReason"]=json!(fallback_reason)}
    Ok(json!({"ok":true,"check":check,"reviewRequired":matches!(configured,"cli"|"api")}))
}
fn aggregate(root:&Path,targets:&[PathBuf],security:bool,runner:&str,rules:&V)->R<V>{
    let mut checks=vec![];
    let mut issues=vec![];
    let mut missing=vec![];
    let mut errors=0u64;
    let mut warnings=0u64;
    let mut min_score:Option<f64>=None;
    let mut failed=false;
    for target in targets{
        let label=target.file_name().and_then(|s|s.to_str()).unwrap_or_default().to_owned();
        let c=one(root,target,None,security,true,runner,rules)?["check"].clone();
        if s(&c,"status")!="passed"{failed=true}
        errors+=c["errors"].as_u64().unwrap_or(0);
        warnings+=c["warnings"].as_u64().unwrap_or(0);
        if let Some(sc)=c["score"].as_f64(){min_score=Some(min_score.map_or(sc,|p|p.min(sc)))}
        checks.push(json!({"name":label,"status":c["status"]}));
        for mut i in c["issues"].as_array().cloned().unwrap_or_default(){
            if let Some(rule)=i["rule"].as_str(){i["rule"]=json!(format!("{label}:{rule}"))}
            issues.push(i);
        }
        missing.extend(c["missing"].as_array().cloned().unwrap_or_default());
    }
    Ok(json!({"engine":runner,
        "checks":checks,"profiles":[{"name":"nested-bundle","notes":[format!("{}개 하위 스킬",targets.len())]}],
        "issues":issues,"status":if failed{"failed"}else{"passed"},"score":min_score,
        "errors":errors,"warnings":warnings,"missing":missing}))
}
fn one(root:&Path,id:&Path,draft:Option<&str>,security:bool,reuse:bool,runner:&str,rules:&V)->R<V>{
    let tag=if runner!="skillevaluator"{format!("{runner}-v4-{rules}")}else{"1.5.0-supply-v4".to_owned()};
    let cache=folder(root).join(format!("{}.json",hash(&format!("{tag}:{}",id.to_string_lossy()))));
    let v=snapshot::get(&root.join("skills").join(id),draft.is_some())?;
    if reuse&&!security&&draft.is_none(){
        if let Ok(Some(mut row))=File::open(&cache)?.read(){
            if row["hash"]==v.hash&&row["check"].is_object(){
                row["skipped"]=json!(true);
                return Ok(row)
            }
        }
    }
    let check=if runner!="skillevaluator"{
        let mut out=local::run(id,&v,draft,rules)?;
        if runner=="creator"{creator::apply(&v,draft,&mut out)?}
        if runner=="merged"{
            if creator::apply(&v,draft,&mut out).is_err(){merged::missing(&mut out,"skill-creator")}
            match evaluate::run(id,&v,draft,security){
                Ok(other)=>merged::combine(&mut out,other),
                Err(_)=>merged::missing(&mut out,"NVIDIA SkillEvaluator"),
            }
            out["engine"]=json!("merged");
        }
        out
    }else{
        let local=local::run(id,&v,draft,rules)?;
        let mut out=evaluate::run(id,&v,draft,security)?;
        report::supply(&mut out,&local)?;
        out
    };
    let done=matches!(s(&check,"status"),"passed"|"failed")&&check["missing"]==json!([]);
    let row=json!({"hash":v.hash,"check":check,"at":crate::usage::millis()});
    if done && !security && draft.is_none(){File::open(cache)?.save(&row)?}
    Ok(row)
}
