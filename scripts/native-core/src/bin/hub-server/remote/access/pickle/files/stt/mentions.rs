use super::*;
fn path(v:&V,dir:&str)->Option<String>{
    let p=checked::absolute(text(v)).ok()?;
    if !p.starts_with(root().ok()?.join(dir))||!checked::directory(p.parent()?).ok()?||!trusted(&p){return None}
    let name=p.to_str()?;
    (!name.contains(char::is_control)).then(||name.to_owned())
}
pub(in crate::remote::access::pickle) fn expand(s:&str)->Result<String>{
    if !s.contains("@F")&&!s.contains("@f"){return Ok(s.into())}
    let db=filelist()?;
    let re=regex::Regex::new(r"(?i)@F[0-9]+\b").unwrap();
    let mut left=40;
    let mut total=0;
    let out=re.replace_all(s,|cap:&regex::Captures<'_>|{
        let id=&cap[0];
        let Ok(f)=get(&db,id)else{return id.into()};
        let Some(p)=path(&f["path"],"files")else{return id.into()};
        if left==0||total>=32000{return id.into()}
        let extra=if f["transcript"]["status"]=="done"{
            path(&f["transcript"]["path"],"stt").map(|v|format!(", transcript {v}")).unwrap_or_default()
        }else{String::new()};
        left-=1;total+=p.len()+extra.len();
        format!("{id} ({p}{extra})")
    });
    Ok(out.into_owned())
}
