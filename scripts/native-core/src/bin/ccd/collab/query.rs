use super::*;
pub(super) fn path(a:&Args,sub:&str)->Option<String>{
    let (url,flags):(&str,&[(&str,&str)])=match sub{
        "status"=>return Some(String::new()),
        "graph"=>return Some("/visualization".into()),
        "find"=>("/collaborators",&[("file","file"),("task","taskId"),("role","role"),("agent","agent")]),
        "inbox"=>("/inbox",&[("session","sessionId"),("term","termId"),("task","taskId"),("status","status")]),
        _=>return None,
    };
    let query=flags.iter().filter(|(k,_)|!a.get(k).is_empty()).map(|(k,name)|format!("{name}={}",encode(a.get(k)))).collect::<Vec<_>>().join("&");
    Some(if query.is_empty(){url.to_owned()}else{format!("{url}?{query}")})
}
