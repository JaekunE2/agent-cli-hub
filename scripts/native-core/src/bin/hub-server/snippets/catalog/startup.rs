use super::*;
mod required;
mod guide;
const BLOCK:Fail=(Code::CONFLICT,"프로젝트를 시작하기 전에 공통 자원의 필수 MCP 연결과 선택한 CLI 설정을 확인하세요.");

fn enabled(row:&V,cli:&str)->bool{
    row["enabled"]!=false&&targets(row,false).as_array().is_some_and(|a|a.iter().any(|v|v==cli))
}
struct Run<'a>{
    cli:&'a str,token:&'a str,applied:Vec<String>,omitted:Vec<V>,blocked:bool,
}
impl Run<'_>{
    fn mark(&mut self,id:String,reason:&str){
        let id=crate::redaction::clean(&id,self.token);
        if reason.is_empty(){self.applied.push(id)}
        else{self.omitted.push(json!({"id":id,"reason":reason}))}
    }
}

// Project launch observes the selected account. No profile writes, commands,
// background network requests or activation of disabled tools during startup.
pub(crate) fn project_vault(spec:&V,token:&str)->R<Option<V>>{
    let cli=s(&spec["meta"],"agent");
    if !CLIS.contains(&cli){return Ok(None)}
    let _guard=WRITE.try_lock().map_err(|_|(Code::CONFLICT,"공통 자원 적용 후 다시 시작하세요."))?;
    let root=vault()?;
    if !files::directory(&root).map_err(|_|IO)?{return Ok(None)}
    let manifest=object(root.join("manifest.json"))?.1;
    let mut run=Run{cli,token,applied:vec![],omitted:vec![],blocked:false};
    if manifest["autoLoad"]==false{
        run.mark("shared".into(),"autoload-disabled");
    }else{
        let p=inspect::Profile::for_env(cli,&spec["env"])?;
        run.required(&root,&manifest,&p)?;
        run.guide(&root,&manifest,&p)?;
    }
    if run.blocked{return Err(BLOCK)}
    if run.applied.is_empty()&&run.omitted.is_empty(){return Ok(None)}
    run.applied.truncate(128);
    run.omitted.truncate(128);
    Ok(Some(json!({"area":"terminal","agent":cli,"at":crate::usage::millis(),
        "applied":run.applied,"omitted":run.omitted})))
}
