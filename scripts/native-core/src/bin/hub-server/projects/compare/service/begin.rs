use super::*;
pub(super) fn start(scope:&Scope,prior:&V,catalog:&V,b:&V)->Checked<(V,Vec<worker::Job>)>{
    if prior["state"]=="running"||prior["state"]=="interrupted"&&prior["native"]!=1{return Err(stale())}
    let screen=screen::read(&b["screen"])?;
    let prompt=if !scope.chat.is_null(){
        let text=s(&b["prompt"]).trim();
        if text.is_empty()||text.chars().count()>5000{return Err(bad())}
        text.to_owned()
    }else{
        format!("{}\n{}",s(&scope.card["title"]),s(&scope.card["detail"]))
    };
    if prompt.trim().is_empty()||prompt.contains('\0')||crate::redaction::clean(&prompt,"")!=prompt{return Err(bad())}
    let path=s(&b["path"]).replace('\\',"/");
    if path.is_empty()&&screen.is_null(){return Err(bad())}
    let choices=targets::initial(catalog,b)?;
    let mut run=json!({"id":key()?,"state":"running","native":1,"project":scope.project,
        "task":scope.task,"version":scope.version(),"cwd":scope.cwd,"scope":scope.basis(),"startedAt":now(),
        "prompt":prompt,"repair":b["repair"]==true,"path":path,"screen":screen,"candidates":[]});
    if !scope.chat.is_null(){run["chatScope"]=scope.chat.clone()}
    repo::pin(scope,&mut run)?;
    Ok((run,choices.into_iter().map(worker::Job::new).collect()))
}
