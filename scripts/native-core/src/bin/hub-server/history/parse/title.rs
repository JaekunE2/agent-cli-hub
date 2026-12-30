use super::{Info,V,text};
pub(super) fn update(info:&mut Info,event:&V){
    if event["isSidechain"]==true{return}
    let (rank,key)=match text(&event["type"]){
        "custom-title"=>(3,"customTitle"),
        "ai-title"=>(2,"aiTitle"),
        "summary"=>(1,"summary"),
        _=>return
    };
    let name=text(&event[key]).trim();
    if name.is_empty()||info.title_rank>rank{return}
    info.title=name.chars().filter(|c|!c.is_control()).take(160).collect();
    info.title_rank=rank;
}
pub(in crate::history) fn sample(info:&mut Info,chunk:&[u8],partial:bool){
    for line in chunk.split(|v|*v==b'\n').skip(usize::from(partial)){
        let Ok(raw)=std::str::from_utf8(line)else{continue};
        if !["\"custom-title\"","\"ai-title\"","\"summary\""].iter().any(|p|raw.contains(p)){continue}
        if let Ok(e)=serde_json::from_slice(line){update(info,&e)}
    }
}
#[test]
fn latest_custom_title_is_not_overwritten_by_automation(){
    let mut info=Info::default();
    sample(&mut info,br#"{"type":"ai-title","aiTitle":"AI title"}
{"type":"summary","summary":"backup"}"#,false);
    assert_eq!(info.title,"AI title");
    sample(&mut info,br#"first incomplete row
{"type":"custom-title","customTitle":"mine"}
{"type":"ai-title","aiTitle":"next"}
{"type":"custom-title","customTitle":"latest"}
{"type":"custom-title","customTitle":"other","isSidechain":true}"#,true);
    assert_eq!(info.title,"latest");
}

