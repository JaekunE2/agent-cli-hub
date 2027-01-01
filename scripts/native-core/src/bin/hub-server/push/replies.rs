use super::*;
mod notice;
mod claim;
mod access;
pub(super) use access::{Source,handle,status};

// Ephemeral by design. Restart, re-registration and revocation invalidate every outstanding reply.
#[derive(Default)]
pub(super) struct Grants(HashMap<String,Grant>);
struct Grant{
    owner:String,
    until:u64,
    pending:Vec<notice::Ticket>,
}
impl Grants{
    pub(super) fn remove(&mut self,sub:&V){self.0.remove(text(&sub["endpoint"]));}
    fn for_owner(&self,sub:&V,owner:&str,now:u64)->Option<&Grant>{
        self.0.get(text(&sub["endpoint"])).filter(|g|g.until>now&&g.owner==owner)
    }
    fn allow(&mut self,sub:&V,owner:&str,limit:u64,now:u64)->u64{
        let until=limit.min(now.saturating_add(3600000));
        self.0.insert(text(&sub["endpoint"]).into(),Grant{owner:owner.into(),until,pending:Vec::new()});
        until
    }
    fn revoke(&mut self,id:Option<&str>){
        self.0.retain(|_,g|!g.owner.strip_prefix("relay:").is_some_and(|key|id.is_none_or(|v|key==v)));
    }
}
pub(crate) fn revoke_replies(id:Option<&str>){
    if let Some(s)=INSTANCE.get(){
        if let Ok(mut data)=s.data.lock(){data.grants.revoke(id)}
    }
}
fn now()->u64{crate::usage::millis() as u64}
fn denied()->Reply{error(Code::FORBIDDEN,"reply-denied")}
fn expired()->Reply{error(Code::GONE,"reply-expired")}
#[cfg(test)] mod tests;
