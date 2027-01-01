use super::*;

// Resolve only visible files of this session. A relay alias never grants access by path.
pub(crate) fn verified(b:&V,relay:bool,msg:&V)->Option<(String,String,Option<String>)>{
    let sid=b["sid"].as_str()?;
    let wanted=b["path"].as_str()?;
    let list=read::entries(sid,false).ok()?;
    let row=rows(&list["items"]).iter().find(|row|{
        let p=text(&row["path"]);
        if relay{remote::alias(sid,p)==wanted}else{p==wanted}
    })?;
    if !row["msg"].is_null()&&row["msg"]!=b["at"]{return None}
    let path=row["path"].as_str()?;
    let listed=metadata::listed(sid,path).ok()?;
    let (file,info)=metadata::inspect(&listed).ok()??;
    if !matches!((text(&b["kind"]),text(&info["ext"])),
        ("image","png")|("html","html"|"htm")|("data","json"|"csv"|"tsv")){return None}
    let digest=content::fingerprint(&file)?;
    if b["version"]!=content::tag(&file,&digest)?{return None}
    let origin=info["mtime"].as_u64().and_then(|mtime|
        crate::history::work::record::identify(b,msg,&listed,mtime,&digest));
    Some((path.to_owned(),digest,origin))
}
