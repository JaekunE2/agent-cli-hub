use super::*;
mod changes;
pub(super) use changes::{Change,make as prepare};
pub(super) struct Plan{
    pub items:Vec<(&'static str,Vec<Change>)>,
    pub stamp:String,pub public:V,pub auto:bool,
}
pub(super) fn state(root:&Path,list:&[Change],after:bool)->String{
    let mut values=vec![json!(root)];
    for c in list{
        let next=if after&&(c.before.is_some()||!c.after.is_empty()){Some(c.after.as_str())}
                 else{c.before.as_deref()};
        values.push(json!([c.path,next.map(|s|digest(s.as_bytes()))]));
    }
    digest(json!(values).to_string().as_bytes())
}
pub(super) fn make(root:&Path,b:&V,m:&V,token:&str)->R<Plan>{
    let ids=b.get("clis").map(|v|v.as_array().ok_or(BAD)).transpose()?;
    if let Some(ids)=ids{
        if ids.is_empty()||ids.len()>CLIS.len()||ids.iter().any(|v|!CLIS.contains(&v.as_str().unwrap_or(""))){return Err(BAD)}
    }
    let mut items=vec![];
    let mut public=json!({});
    let active=profile::has_source(root,m)?;
    let auto=active&&m["autoLoad"]!=false;
    let mut hashes=vec![json!([root,m,b["clis"]])];
    for cli in CLIS{
        if ids.is_some_and(|list|!list.iter().any(|v|v==cli)){continue}
        if !active{
            public[cli]=json!({"action":"keep","files":0,"backups":0});
            continue
        }
        let expected=profile::expected(root,cli,m)?;
        if expected.len()>1048576||crate::redaction::clean(&expected,token)!=expected{
            return Err((Code::BAD_REQUEST,"공통 지침의 크기와 민감한 내용을 확인하세요."))
        }
        let (list,action)=prepare(cli,&expected)?;
        public[cli]=json!({"action":action,"files":list.iter().filter(|c|c.changed()).count(),
            "backups":list.iter().filter(|c|c.before.is_some()&&c.changed()).count()});
        hashes.push(json!([cli,state(root,&list,false),state(root,&list,true)]));
        items.push((cli,list));
    }
    let stamp=digest(json!(hashes).to_string().as_bytes());
    Ok(Plan{items,public,stamp,auto})
}
