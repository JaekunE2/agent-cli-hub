use super::*;

// Resolve only visible files of this session. A relay alias never grants access by path.
pub(crate) fn verified(b:&V,relay:bool)->Option<String>{
    let sid=b["sid"].as_str()?;
    let wanted=b["path"].as_str()?;
    let list=read::entries(sid,false).ok()?;
    let row=rows(&list["items"]).iter().find(|row|{
        let p=text(&row["path"]);
        if relay{remote::alias(sid,p)==wanted}else{p==wanted}
    })?;
    if !row["msg"].is_null()&&row["msg"]!=b["at"]{return None}
    let path=row["path"].as_str()?;
    let (file,info)=metadata::inspect(&metadata::listed(sid,path).ok()?).ok()??;
    if !matches!((text(&b["kind"]),text(&info["ext"])),
        ("image","png")|("html","html"|"htm")|("data","json"|"csv"|"tsv")){return None}
    (b["version"]==stream::version(&file)?).then(||path.to_owned())
}
