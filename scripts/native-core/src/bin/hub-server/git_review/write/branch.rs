use super::*;
mod state;
mod local;
mod sync;
mod conflict;
mod replay;
const SHARED:Failure=(StatusCode::CONFLICT,"다른 세션과 공유하는 폴더에서는 원격 조회만 가능합니다.");
const INVALID_STATE:Failure=(StatusCode::CONFLICT,"현재 브랜치·변경 내용·충돌 상태를 다시 확인하세요.");
fn owner(terms:&[V],s:&scope::Scope,q:&V,dir:&str,a:&str)->Result<usize>{
    let t=target::owner(terms,text(&q["ownerTerm"]),&q["ownerStarted"])?;
    if target::key(t)!=s.owner||s.remote&&!session::same(Path::new(&s.cwd),Path::new(dir)){return Err(DENIED)}
    guard::bound(s,q,dir,terms,false)?;
    let n=read::peers(dir,terms,&s.owner);
    if !matches!(a,"fetch"|"list"|"issues"|"jobs"|"trace"){
        if n>0{return Err(SHARED)}
        if t["busy"]==true||t["status"]=="busy"||t["restoring"]==true{return Err(BUSY)}
    }
    Ok(n)
}
pub(super) fn apply(h:&Hub,q:&V,remote:bool,terms:&[V])->Result<V>{
    let a=text(&q["action"]);
    if text(&q["ownerTerm"]).is_empty(){return Err(DENIED)}
    let s=scope::Scope::resolve(q,remote,terms)?;
    let dir=root(&directory(&s.cwd)?)?;
    let d=dir.as_str();
    let n=owner(terms,&s,q,d,a)?;
    if a=="list"{
        let mut view=state::read(d,remote)?;
        view["shared"]=json!(n);
        return Ok(view)
    }
    if matches!(a,"issues"|"jobs"|"trace"){
        if remote{return Err(DENIED)}
        let v=crate::projects::plan::gitlab_session(d,q,&h.auth.token)
            .map_err(|e|(StatusCode::UNPROCESSABLE_ENTITY,e))?;
        let (live,_)=tokio::runtime::Handle::current().block_on(h.host.display(&h.auth.token)).map_err(|_|FAILED)?;
        let current=scope::Scope::resolve(q,false,&live)?;
        if current.rev!=s.rev||current.owner!=s.owner||current.cwd!=s.cwd||root(&current.cwd)?!=dir{return Err(STALE)}
        owner(&live,&current,q,d,a)?;
        return Ok(v)
    }
    let _lease=lock()?;
    let v=state::read(d,remote)?;
    if ["branch","head","stateKey"].iter().any(|k|q[*k]!=v[*k]){return Err(STALE)}
    let (live,_)=tokio::runtime::Handle::current().block_on(h.host.display(&h.auth.token)).map_err(|_|FAILED)?;
    owner(&live,&s,q,d,a)?;
    if scope::Scope::resolve(q,remote,&live)?.rev!=s.rev||root(&s.cwd)?!=dir{return Err(STALE)}
    if v["rebase"]==true||!rows(&v,"conflicts").is_empty()||matches!(a,"rebase"|"continue"|"abort"|"ours"|"theirs"|"resolved"){
        return replay::run(d,q,&v)
    }
    if matches!(a,"fetch"|"pull"){sync::run(d,q,&v,remote)?}else{local::run(d,q,&v)?}
    Ok(json!({"ok":true}))
}
