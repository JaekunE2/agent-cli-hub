use super::*;
pub(in crate::projects::options) fn model(id:&str)->bool{
    !id.is_empty()&&id.len()<=120&&!id.starts_with('-')&&
        id.bytes().all(|c|c.is_ascii_alphanumeric()||b"_.-:/[]+".contains(&c))&&crate::redaction::clean(id,"")==id
}
pub(super) fn push(out:&mut Vec<V>,id:&str,display:&str){
    push_meta(out,id,display,None);
}
pub(super) fn push_meta(out:&mut Vec<V>,id:&str,display:&str,meta:Option<V>){
    if out.len()>=256||!model(id)||out.iter().any(|v|v["id"]==id){return}
    let name=display.trim();
    let label=if name.is_empty()||name==id||name.len()>250||name.chars().any(char::is_control)||
        name.contains(['<','>'])||crate::redaction::clean(name,"")!=name{id.to_string()}
        else if name.contains(id){name.into()}else{format!("{name} ({id})")};
    let mut item=json!({"id":id,"label":label});
    if let (Some(dst),Some(V::Object(src)))=(item.as_object_mut(),meta){
        for key in ["efforts","defaultEffort","supportsFast","contextWindow","maxContextWindow"]{
            if let Some(val)=src.get(key){dst.insert(key.to_owned(),val.clone());}
        }
    }
    out.push(item);
}
pub(in crate::projects::options) fn label(id:&str)->Option<&'static str>{
    Some(match id{
        ""=>"CLI 기본값","minimal"=>"최소 (minimal)","low"=>"낮음 (low)","medium"=>"보통 (medium)",
        "high"=>"높음 (high)","xhigh"=>"매우 높음 (xhigh)","ultra"=>"울트라 (ultra)","max"=>"최대 (max)",
        "persistent"=>"지속 (persistent)",
        _=>return None
    })
}
pub(super) fn efforts(agent:&str,levels:&[String])->V{
    let mut items=vec![json!({"id":"","label":label("")})];
    for id in levels{
        if let Some(name)=label(id){
            if !items.iter().any(|v|v["id"]==*id){items.push(json!({"id":id,"label":name}))}
        }
    }
    if items.len()==1&&agent!="cursor"{
        for id in ["low","medium","high","xhigh","max","ultra"]{
            if id!="ultra"||agent=="codex"{items.push(json!({"id":id,"label":label(id)}))}
        }
    }
    V::Array(items)
}
