use super::*;
use axum::body::Bytes;

pub async fn converted(h:HeaderMap,State(hub):State<Hub>,Query(q):Query<Params>,data:Bytes)->Reply{
    local(&h)?;
    if h.get("x-hub-convert").and_then(|v|v.to_str().ok())!=Some("1"){return Err(denied())}
    let b=json!(q);
    let ext=text(&b["ext"]);
    let name=text(&b["name"]);
    if !matches!(ext,"pdf"|"zip"|"jpg"|"jpeg"|"png"|"webp"|"gif"|"bmp"|"avif"|"txt"|"md"|
        "csv"|"json"|"docx"|"xlsx"|"pptx"|"odt"|"ods"|"mp4"|"mp3"|"wav"|"webm"|"ogg"|"flac")||
        data.is_empty()||name.is_empty()||name.starts_with('.')||name.len()>240||
        name.chars().any(|c|c.is_control()||r#"<>:"/\|?*"#.contains(c)){
        return Err(fail(Code::BAD_REQUEST,"저장할 수 없는 파일 이름 또는 형식입니다."))
    }
    let (key,cwd)=target::resolve(&hub,&b,true).await?;
    spawn_blocking(move||{
        let root=files::absolute(cwd.as_deref().ok_or_else(denied)?).map_err(|_|denied())?;
        if root.parent().is_none()||!files::directory(&root).unwrap_or(false){return Err(denied())}
        let id=crate::schedule::storage::digest(&data);
        let path=root.join(format!("{}-변환-{}.{}",text(&b["name"]),&id[..16],text(&b["ext"])));
        let path=metadata::safe(path.to_str().ok_or_else(denied)?)?;
        if path.parent()!=Some(root.as_path()){return Err(denied())}
        // A lost reply can be retried without overwriting an existing file.
        storage::change(&key,|entry|{
            if files::create(&path,&data).is_err(){
                let existing=files::read(&path,data.len()).map_err(|_|changed())?.ok_or_else(error)?;
                if existing.as_slice()!=data.as_ref(){return Err(changed())}
                let name=path.to_str().ok_or_else(denied)?;
                if let Some(pin)=rows(&entry["pinned"]).iter().find(|p|same(text(&p["path"]),name)){
                    if visible(entry,name){
                        return Ok(json!({"ok":true,"path":name,"pinId":pin_id(&key,pin)}))
                    }
                }
            }
            pins::put(entry,&key,&json!({"path":path}),true)
        }).map(Json)
    }).await.map_err(|_|error())?
}
