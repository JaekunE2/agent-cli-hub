use super::*;
pub(in crate::plugins) fn init(cfg:&V){
    DRIVES.get_or_init(||{
        let mut result=vec![];
        if let Some(d)=read("gx10",&json!({"url":cfg["driveUrl"],"label":cfg["driveLabel"]})){result.push(d)}
        if let Some(map)=cfg["drives"].as_object(){
            for (id,v) in map.iter().take(16){
                let Some(d)=read(id,v)else{continue};
                result.retain(|prior|prior.id!=*id);
                result.push(d);
            }
        }
        result
    });
}

pub(in crate::plugins) fn enabled()->bool{!drives().is_empty()}
pub(in crate::plugins) fn state(out:&mut V){
    out["drive"]=json!(by_id("gx10").is_ok());
    out["nativeDrives"]=json!(true);
    out["drives"]=json!(drives().iter().filter(|d|d.id!="gx10").map(|d|
        json!({"id":d.id,"label":d.label,"sub":d.sub,"local":d.local})).collect::<Vec<_>>());
}

fn read(id:&str,v:&V)->Option<Drive>{
    if id.is_empty()||id.len()>50||!id.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'_'|b'-')){return None}
    let url=reqwest::Url::parse(text(&v["url"])).ok()?;
    if !matches!(url.scheme(),"http"|"https")||url.host_str().is_none()||url.query().is_some()||
        url.fragment().is_some()||!url.username().is_empty()||url.password().is_some(){return None}
    let label=match clean(&v["label"],100){
        s if !s.is_empty()=>s,
        _ if id=="gx10"=>"GX10 드라이브".into(),
        _=>id.to_owned()
    };
    let local=v["local"].as_str().filter(|s|crate::library::files::absolute(s).is_ok()).map(str::to_owned);
    let letter=v["letter"].as_str().filter(|s|s.len()==2&&s.ends_with(':')&&s.as_bytes()[0].is_ascii_alphabetic()).map(str::to_owned);
    let unc=v["unc"].as_str().filter(|s|valid_unc(s)).map(str::to_owned);
    let start=v["start"].as_str().filter(|s|crate::library::files::absolute(s).is_ok()).map(str::to_owned);
    Some(Drive{unc,start,id:id.to_owned(),label,sub:clean(&v["sub"],160),local,letter,base:url.as_str().trim_end_matches('/').into()})
}

fn valid_unc(s:&str)->bool{
    let Some(rest)=s.strip_prefix(r"\\")else{return false};
    let Some((host,share))=rest.split_once('\\')else{return false};
    host.len()<=255&&host.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'.'|b'-'|b'_'))&&
        host.as_bytes().first().is_some_and(u8::is_ascii_alphanumeric)&&
        !share.is_empty()&&share.len()<=255&&!share.ends_with([' ','.'])&&
        !share.contains(['\\','/',':','"','*','?','<','>','|'])&&!share.chars().any(char::is_control)
}
#[cfg(test)]
#[test]
fn only_named_shares(){
    assert!(valid_unc(r"\\nas-01\문서 공유"));
    for path in [r"\\.\pipe",r"\\?\UNC",r"\\nas\..\child",r"\\nas\share/other",r"\\nas\..",r"\\nas\*"]{
        assert!(!valid_unc(path));
    }
}
