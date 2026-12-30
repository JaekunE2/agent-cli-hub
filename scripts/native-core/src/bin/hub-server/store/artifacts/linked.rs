use super::*;
use std::sync::LazyLock;
static LINK:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
    r"\]\(\s*<?((?:[^()<>\r\n]|\([^()\r\n]*\))+)>?\)").unwrap());
mod scope;
pub(super) mod outputs;
pub(super) fn messages(id:&str,limit:&str)->Option<V>{
    let q=Params::from([("id".into(),id.into()),("limit".into(),limit.into())]);
    crate::history::transcript::read(&q,false)
}
pub(super) fn add(key:&str,e:&V,items:&mut Vec<V>){
    let Some(doc)=(if crate::structured::valid_id(key){
        crate::structured::artifact_messages(key)
    }else{messages(key,"120")})else{return};
    if doc["agent"]=="agy"{brain::add(key,e,items)}
    let scope=scope::Scope::from(&doc);
    let base=doc["base"].as_u64().unwrap_or_default();
    let messages=rows(&doc["messages"]);
    let mut seen=std::collections::HashSet::new();
    let mut checked=0;
    for (i,msg) in messages.iter().enumerate().rev(){
        if msg["role"]!="assistant"{continue}
        let mut collect=|candidate:Option<(PathBuf,bool)>,linked:bool|{
            let Some((file,fresh))=candidate else{return};
            let Some(name)=file.to_str()else{return};
            if !visible(e,name)||!seen.insert(name.to_lowercase())||items.iter().any(|v|same(text(&v["path"]),name)){return}
            if let Ok(Some((_,mut info)))=metadata::inspect(&file){
                if fresh&&!scope.recent(&info){return}
                info["source"]=json!("auto");
                info["linked"]=json!(linked);
                info["main"]=outputs::main_item(&info,linked).into();
                info["msg"]=json!(base+i as u64);
                info["linkedAt"]=json!(scope::stamp(&msg["ts"]));
                info["role"]=json!("assistant");
                items.push(info);
            }
        };
        for cap in LINK.captures_iter(text(&msg["text"])){
            if checked>=80{return}
            checked+=1;
            collect(scope.path(&cap[1]),true)
        }
        for name in outputs::files(msg){
            if checked>=80{return}
            checked+=1;
            collect(scope.output(name),false)
        }
    }
}
