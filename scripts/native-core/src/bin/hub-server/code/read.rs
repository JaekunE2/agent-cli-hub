use super::*;
pub(super) fn mtime(m:&fs::Metadata)->u64{
    m.modified().ok().and_then(|v|v.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0,|t|((t.as_nanos()+500000)/1000000)as u64)
}
pub(super) fn result(root:&Root,f:&File,bytes:&[u8],m:&fs::Metadata)->V{
    let lines=if bytes.is_empty(){0}else{1+bytes.iter().filter(|&&c|c==b'\n').count()};
    json!({"ok":true,"root":root.label,"path":f.rel,"size":bytes.len(),"lineCount":lines,
        "hash":digest(bytes),"mtimeMs":mtime(m)})
}
pub(super) fn open(root:&Root,f:&File)->Result<V>{
    let m=plain(&f.full).ok_or_else(missing)?;
    if !m.is_file(){return Err(bad())}
    if m.len()>MIB as u64{return Err(fail(Code::PAYLOAD_TOO_LARGE,"편집기에서 열 수 있는 파일은 최대 1MB입니다."))}
    let b=files::read(&f.full,MIB).map_err(|_|io())?.ok_or_else(missing)?;
    let s=std::str::from_utf8(&b).ok().filter(|v|!v.contains('\0'))
        .ok_or_else(||fail(Code::UNSUPPORTED_MEDIA_TYPE,"UTF-8 텍스트 파일만 편집할 수 있습니다."))?;
    let mut v=result(root,f,&b,&m);
    v["content"]=json!(s);
    v["abs"]=json!(root.name(f));
    Ok(v)
}
pub(super) fn tree(root:&Root,dir:&str)->Result<V>{
    let d=if dir.is_empty(){File{rel:String::new(),full:root.dir.clone()}}else{root.file(dir)?};
    let mut items=Vec::new();
    for e in fs::read_dir(d.full).map_err(|_|missing())?.flatten(){
        let Ok(name)=e.file_name().into_string()else{continue};
        if !root.allowed(&name)||root.remote&&super::path::visible(&e.path()).is_err(){continue}
        let Some(m)=plain(&e.path())else{continue};
        let rel=if d.rel.is_empty(){name.clone()}else{format!("{}/{name}",d.rel)};
        let mut v=json!({"name":name,"path":rel,"kind":if m.is_dir(){"dir"}else{"file"}});
        if m.is_file(){v["size"]=json!(m.len())}
        items.push(v);
    }
    items.sort_by_cached_key(|i|(i["kind"]!="dir",text(&i["name"]).to_lowercase()));
    Ok(json!({"ok":true,"root":root.label,"dir":d.rel,"items":items}))
}
