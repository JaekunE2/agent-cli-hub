use super::*;
pub(super) fn alias(kind:&str,id:&str,dir:&str)->String{
    let v=crate::schedule::storage::digest(format!("{kind}\0{id}\0{dir}").as_bytes());
    format!("hub-git/{}",&v[..32])
}
pub(super) struct Scope{
    pub(super) cwd:String,pub(super) display:String,pub(super) remote:bool,
    pub(super) owner:String,pub(super) rev:u64,
}
impl Scope{
    pub(super) fn session(t:&V,remote:bool)->Self{
        let (rev,pin)=target::current(t);
        let cwd=pin.unwrap_or_else(||text(&t["cwd"]).into());
        let display=if remote{target::public(t,&cwd,rev)}else{cwd.clone()};
        Self{cwd,display,remote,owner:target::key(t),rev}
    }
    pub(super) fn resolve(q:&V,remote:bool,terms:&[V])->Result<Self>{
        let (cwd,id,owner)=(text(&q["cwd"]),text(&q["id"]),text(&q["ownerTerm"]));
        if !owner.is_empty()&&!id.is_empty(){return Err(DENIED)}
        if !owner.is_empty(){
            let stamp=q.get("resolveStarted").unwrap_or(&q["ownerStarted"]);
            let t=target::owner(terms,owner,stamp)?;
            let s=Self::session(t,remote);
            if !q["targetRevision"].is_null()&&number(&q["targetRevision"])!=Some(s.rev){return Err(STALE)}
            if cwd.is_empty()||s.display==cwd||!q["resolveStarted"].is_null(){return Ok(s)}
            if remote||!stamp.is_null(){return Err(STALE)}
        }
        if remote&&id.is_empty()&&cwd.starts_with("hub-git/"){
            for t in terms.iter().filter(|t|target::eligible(t)){
                let s=Self::session(t,true);
                if s.display==cwd{return Ok(s)}
            }
        }
        let make=|dir:&str,display:String|Self{cwd:dir.into(),display,remote,owner:String::new(),rev:0};
        if !remote&&!cwd.is_empty()&&id.is_empty(){return Ok(make(cwd,cwd.into()))}
        if id.is_empty()&&(!remote||!cwd.starts_with("hub-git/")){return Err(DENIED)}
        for p in crate::projects::snapshot().ok_or(FAILED)?.iter(){
            if !id.is_empty()&&p["id"]!=id||p["archived"]==true||p["deleted"]==true{continue}
            let path=text(&p["cwd"]);
            if path.is_empty(){continue}
            let name=if remote{alias("project",text(&p["id"]),path)}else{path.into()};
            if cwd.is_empty()||name==cwd{return Ok(make(path,name))}
        }
        Err(DENIED)
    }
    pub(super) fn label<'a>(&'a self,root:&'a str)->&'a str{if self.remote{&self.display}else{root}}
}
