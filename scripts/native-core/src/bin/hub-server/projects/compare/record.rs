use super::*;
mod recover;
mod view;
pub(super) use view::output;
static ACTIVE:LazyLock<Mutex<HashSet<String>>>=LazyLock::new(Default::default);
pub(super) struct Lease(String);
impl Lease{
    pub fn acquire(scope:&Scope)->Checked<Self>{
        let name=name(scope)?;
        let mut jobs=ACTIVE.lock().map_err(|_|unavailable())?;
        if jobs.len()>=4{return Err(err(StatusCode::TOO_MANY_REQUESTS,"진행 중인 후보 검증이 끝나면 다시 시도하세요."))}
        if !jobs.insert(name.clone()){return Err(stale())}
        Ok(Self(name))
    }
}
impl Drop for Lease{
    fn drop(&mut self){if let Ok(mut jobs)=ACTIVE.lock(){jobs.remove(&self.0);}}
}
fn name(scope:&Scope)->Checked<String>{
    fn esc(id:&str)->String{
        let mut out=String::new();
        for b in id.bytes(){
            if b.is_ascii_alphanumeric()||b"-_.!~*'()".contains(&b){out.push(b as char)}
            else{out.push_str(&format!("%{b:02X}"))}
        }
        out
    }
    let stem=format!("{}--{}",esc(&scope.project),esc(&scope.task));
    if stem.len()>245{return Err(bad())}
    Ok(format!("data/project-candidates/{stem}.json"))
}
pub(super) fn restore(scope:&Scope,v:&mut V){
    if v["state"]=="running"{recover::from_history(scope,v)}
}
pub(super) fn load(scope:&Scope,recover:bool)->Checked<(File,V)>{
    let path=name(scope)?;
    let file=File::open(path.clone()).map_err(|_|unavailable())?;
    let mut v=file.read().map_err(|_|unavailable())?.unwrap_or_default();
    if !v.is_null()&&(v["project"]!=scope.project||v["task"]!=scope.task||
        !v["candidates"].is_array()||!crate::schedule::input::uuid(s(&v["id"]))){return Err(stale())}
    if recover&&v["state"]=="running"&&!ACTIVE.lock().map_err(|_|unavailable())?.contains(&path){
        recover::from_history(scope,&mut v);
    }
    Ok((file,v))
}
