use crate::remote_rows::{Cache,hash};
use serde_json::{Value as V,json};
use std::sync::{LazyLock,Mutex};
static CACHE:LazyLock<Mutex<Cache>>=LazyLock::new(Default::default);
pub fn pack(scope:&str,body:&mut V,previous:&str)->Option<()>{
    fields(scope,body,previous,["terms","consoles","live","activeApiChats"].map(String::from).to_vec())
}
pub(crate) fn fields(scope:&str,body:&mut V,previous:&str,fields:Vec<String>)->Option<()>{
    if previous.is_empty(){return None}
    let mut keys=vec![];
    for name in &fields{
        let rows=body[name].as_array()?;
        if rows.len()>2000{return None}
        let mut values=Vec::with_capacity(rows.len());
        for row in rows{values.push(hash(&serde_json::to_vec(row).ok()?))}
        keys.push(values);
    }
    let info=CACHE.lock().ok()?.compare(scope.into(),fields.clone(),keys,previous)?;
    body["rowRevision"]=info["rowRevision"].clone();
    if let Some(indices)=info["indices"].as_array(){
        body["rowBase"]=json!(previous);
        for (key,list) in fields.iter().zip(indices){
            for (row,index) in body[key].as_array_mut()?.iter_mut().zip(list.as_array()?){
                if index.is_u64(){*row=index.clone()}
            }
        }
    }
    Some(())
}
