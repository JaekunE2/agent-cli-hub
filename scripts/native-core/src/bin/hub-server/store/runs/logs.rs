use super::*;
use std::sync::LazyLock;
static PARAM:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
    r#"(?i)\b[\w-]*(?:token|secret|password|passwd|api[_-]?key|cookie|authorization)["']?\s*[:=]\s*[^\r\n]+"#).unwrap());

// Never copy stderr or stdout into a scheduled run.
pub(crate) fn scheduled_failure(r:&V)->V{failure::classify(r)["message"].clone()}

pub(in crate::store) struct Mask<'a>{
    token:&'a str,values:Vec<&'a str>,hide:bool,
}
impl<'a> Mask<'a>{
    pub(in crate::store) fn new(app:&'a V,token:&'a str)->Self{
        let mut values:Vec<_>=app["env"].as_object().into_iter().flat_map(|m|m.values())
            .chain(rows(&app["settings"]).iter().map(|s|&s["default"]))
            .filter_map(V::as_str).filter(|s|!s.is_empty()).collect();
        values.sort_unstable_by_key(|s|std::cmp::Reverse(s.len()));
        let hide=!rows(&app["secretRefs"]).is_empty()||values.len()>128;
        if hide{values.clear()}
        Self{token,values,hide}
    }
    fn clean(&self,s:&str,metadata:bool)->String{
        let mut out=crate::redaction::clean(s,self.token);
        for value in &self.values{
            if (!metadata||value.len()>=8)&&out.contains(*value){out=out.replace(*value,"*")}
        }
        PARAM.replace_all(&out,"[REDACTED]").into_owned()
    }
    pub(in crate::store) fn public(&self,r:&V)->V{
        let mut row=json!({});
        for k in ["runId","appId","actionId","kind","status","startedAt","finishedAt","exitCode","scheduled","reason","pinWarning"]{
            if let Some(v)=r.get(k).filter(|v|!v.is_object()&&!v.is_array()){
                row[k]=match v.as_str(){Some(s)=>json!(self.clean(s,true)),None=>v.clone()};
            }
        }
        if let Some(paths)=r["pinnedArtifacts"].as_array(){row["pinnedCount"]=json!(paths.len())}
        if let Some(label)=r["actionLabel"].as_str(){row["actionLabel"]=json!(self.clean(label,true))}
        if let Some(name)=r["outputView"].as_str().filter(|s|!s.is_empty()&&!s.contains(['/', '\\',':'])&&*s!="."&&*s!=".."){
            row["outputView"]=json!(self.clean(name,true));
        }
        if r["scheduled"]==true&&r["status"]!="ok"{
            if r["status"]=="error"||r["reason"]=="TIMEOUT"{row["errorSummary"]=scheduled_failure(r)}
        }else if self.hide||r["kind"]=="agent"{
            row["stdout"]=json!("민감한 설정 또는 프롬프트가 포함될 수 있어 로그를 숨겼습니다.");
        }else{
            for k in ["stdout","stderr"]{
                if let Some(log)=r[k].as_str(){row[k]=json!(self.clean(log,false))}
            }
        }
        row
    }
}
