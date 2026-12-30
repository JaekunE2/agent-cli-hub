use super::*;
use std::collections::HashSet;

pub(super) struct Settings{
    pub users:HashSet<i64>,
    pub sessions:Vec<String>,
    pub token:String,
    pub notify:bool,
    pub proxy:String,
    pub approvals:bool,
}
pub(super) fn load(root:&Path)->Result<Settings>{
    let cfg=read(&root.join("config.json"))?.1;
    let c=&cfg["telegram"];
    if c==false{return Err(BAD.into())}
    let mut proxy=env::var("TELEGRAM_PROXY").unwrap_or_default();
    let mut allowed=env::var("ALLOWED_USER_IDS").ok().unwrap_or_default();
    if allowed.is_empty()&&c["allowedUserIds"].is_null(){
        let home=env::var_os("USERPROFILE").or_else(||env::var_os("HOME")).ok_or(BAD)?;
        let file=PathBuf::from(home).join("ai-usage-dashboard/telegram/.env");
        let values=store::read(&file,32768)?.ok_or(BAD)?;
        let source=std::str::from_utf8(&values).map_err(|_|BAD)?;
        for l in source.lines(){
            let Some((k,v))=l.split_once('=')else{continue};
            let value=v.trim().trim_matches(['\'','"']);
            if k.trim()=="ALLOWED_USER_IDS"{allowed=value.into()}
            if k.trim()=="TELEGRAM_PROXY"&&proxy.is_empty(){proxy=value.to_owned()}
        }
    }
    let ids=if c["allowedUserIds"].is_array(){
        list(&c["allowedUserIds"]).iter().filter_map(user).collect::<HashSet<_>>()
    }else{
        allowed.split(',').filter_map(|s|s.trim().parse::<i64>().ok().filter(|n|*n>0)).collect()
    };
    if ids.is_empty(){return Err(BAD.into())}
    let path=env::var_os("CCD_TELEGRAM_SECRET").map(PathBuf::from)
        .or_else(||c["secretFile"].as_str().map(PathBuf::from)).unwrap_or_else(||{
            let dir=cfg["secretsDir"].as_str().or_else(||cfg["calendar"]["secretsDir"].as_str()).unwrap_or("data/secrets");
            PathBuf::from(dir).join("ccd-telegram.json")
        });
    let secret=read(&root.join(path))?.1;
    let token=text(&secret["token"]);
    let (key,id)=token.split_once(':').ok_or(BAD)?;
    if key.parse::<u64>().ok().is_none_or(|n|n==0)||!(20..=120).contains(&id.len())||
        !id.bytes().all(|x|x.is_ascii_alphanumeric()||x==b'-'||x==b'_'){return Err(BAD.into())}
    let sessions=list(&c["sessionIds"]).iter().filter_map(|v|v.as_str().map(str::to_owned)).collect();
    Ok(Settings{proxy,users:ids,sessions,token:token.into(),notify:c["notifications"]!=false,approvals:c["approvals"]==true})
}
