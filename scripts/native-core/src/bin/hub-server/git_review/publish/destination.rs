use super::*;
pub(super) struct Target{
    pub(super) key:String,pub(super) name:String,pub(super) dest:String,pub(super) link:V,
}
impl Target{
    pub(super) fn label(&self)->String{format!("{}/{}",self.name,self.dest)}
}
pub(super) fn get(dir:&str,view:&V,paired:bool)->Option<Target>{
    let branch=text(&view["branch"]);
    let head=text(&view["commits"][0]["hash"]);
    if !oid(head)||branch.is_empty()||branch=="HEAD"||branch.starts_with('-'){return None}
    let line=git(dir,&["for-each-ref","--count=1",
        "--format=%(refname)%00%(push:remotename)%00%(push:remoteref)%00%(upstream:remotename)%00%(upstream:remoteref)",
        &format!("refs/heads/{branch}")]).ok()?;
    let fields=line.trim_end().split('\0').collect::<Vec<_>>();
    let [reference,push,target,upstream,remote]=fields.as_slice()else{return None};
    if *reference!=format!("refs/heads/{branch}"){return None}
    let name=if !push.is_empty(){*push}else if !upstream.is_empty(){*upstream}else{"origin"};
    if name.starts_with(['-','.'])||!name.bytes().all(|b|b.is_ascii_alphanumeric()||b"_-.".contains(&b)){return None}
    let dest=if !target.is_empty(){target.strip_prefix("refs/heads/")?}
        else if name==*upstream&&*remote==*reference{branch}
        else if name==*upstream&&!remote.is_empty(){return None}
        else{branch};
    if !valid_file(dest)||dest.starts_with('-')||dest.contains(['+','*','?','[','^','~',' ']){return None}
    let urls=git(dir,&["remote","get-url","--push","--all","--",name]).ok()?;
    let mut lines=urls.lines();
    let url=lines.next()?;
    if lines.next().is_some(){return None}
    let link=remote::link(url,paired)?;
    let key=crate::schedule::storage::digest(json!([dir,head,name,dest,url]).to_string().as_bytes());
    Some(Target{key,name:name.into(),dest:dest.into(),link})
}
