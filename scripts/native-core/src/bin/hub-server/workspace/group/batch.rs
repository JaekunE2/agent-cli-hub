use super::*;
use crate::history::policy;
use sha2::{Digest,Sha256};

pub(super) struct Batch{
    pub revision:String,pub total:usize,pub running:usize,pub eligible:Vec<(scope::Scope,String,bool)>
}
impl Batch{
    pub fn collect(s:&V,id:&str,group:&V,map:&V,terms:&[V])->Result<Self>{
        let keys=members::keys(id,map,terms);
        let policy=policy::read().ok_or(IO)?;
        let archived=policy::archived().ok_or(IO)?;
        let mut eligible=vec![];
        let mut stamp=Sha256::new();
        stamp.update(json!([id,group["createdAt"],s["groupFolders"][id],keys]).to_string());
        let mut running=0;
        for name in &keys{
            let q=match members::resolve(name,terms,&policy,&archived){
                Ok(q) if q.editable&&!q.ambiguous=>q,
                Err(IO)=>return Err(IO),
                _=>continue
            };
            let Ok((k,row))=session::locate(s,&q)else{continue};
            if k!=q.key||!row.is_null()&&(!row["revision"].is_u64()||!row["refs"].is_array()){continue}
            let active=terms.iter().any(|t|t["exited"].is_null()&&q.term==format!("term:{}",text(&t["id"])));
            stamp.update(json!([k,q.term,q.generation,active,row]).to_string());
            running+=usize::from(active);
            eligible.push((q,k,active));
        }
        Ok(Self{total:keys.len(),running,eligible,revision:crate::hex(&stamp.finalize())})
    }
    pub fn apply(&self,s:&mut V,primary:&V,claims:&mut Vec<crate::sessions::erase::Claim>)->Result<(usize,usize)>{
        let (mut changed,mut pending)=(0,0);
        for (q,key,active) in &self.eligible{
            let (_,row)=session::locate(s,q)?;
            let before=list(&row["refs"]);
            if before.len()>16{return Err(IO)}
            let refs:Vec<_>=before.iter().filter(|r|r["key"]!=primary["key"]).collect();
            if row["primary"]==*primary&&refs.len()==before.len(){continue}
            if let Some((_,sid))=q.native.strip_prefix("session:").and_then(|n|n.split_once(':')){
                claims.push(crate::sessions::erase::claim(sid).ok_or(STALE)?);
            }
            let rev=row["revision"].as_u64().unwrap_or(0);
            if rev>=9_007_199_254_740_991{return Err(INVALID)}
            let next=json!({"primary":primary,"refs":refs,"revision":rev+1});
            session::assign(s,q,key,next);
            changed+=1;
            pending+=usize::from(*active);
        }
        Ok((changed,pending))
    }
}
