use super::*;
use std::collections::BTreeMap;
pub(super) fn list(d:&str)->Result<Vec<V>>{
    let raw=git(d,&["ls-files","-u","-z"])?;
    let mut stages=BTreeMap::new();
    for row in raw.split_terminator('\0'){
        let (entry,name)=row.split_once('\t').ok_or(FAILED)?;
        let slots=stages.entry(name).or_insert(["";2]);
        let mut p=entry.split(' ');
        if let (Some("100644"|"100755"),Some(id),Some(n))=(p.next(),p.next(),p.next()){
            if oid(id)&&matches!(n,"2"|"3"){slots[usize::from(n=="3")]=id}
        }
    }
    Ok(stages.into_iter().map(|(name,[a,b])|{
        let mut file=json!({"name":name});
        if a.is_empty()||b.is_empty()||!valid_file(name)||!stats::allowed(name){return file}
        let p=Path::new(d).join(name);
        if !p.parent().is_some_and(|v|files::directory(v).unwrap_or(false)){return file}
        if let Ok(Some(mut bytes))=files::read(&p,4*1024*1024-1){
            if bytes.contains(&0){return file}
            let marker=bytes.split(|b|*b==b'\n').any(|l|[b"<<<<<<<",b"=======",b">>>>>>>"].iter().any(|m|l.starts_with(*m)));
            file["markers"]=json!(marker);
            bytes.extend_from_slice(a.as_bytes());
            bytes.extend_from_slice(b.as_bytes());
            file["version"]=json!(crate::schedule::storage::digest(&bytes));
        }
        file
    }).collect())
}
