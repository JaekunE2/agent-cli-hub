use super::*;

fn encode(cwd: &str,paths: &[V]) -> Result<Vec<V>> {
    let mut out = vec![];
    let mut remaining = MAX;
    if paths.len()>4 {return Err(BAD)}
    for file in paths {
        let (path,kind,len) = resolve(cwd,text(file))?;
        if len<12 || len>remaining {return Err(BAD)}
        let bytes = files::read(&path,len as usize).map_err(|_|BAD)?.ok_or(BAD)?;
        if bytes.len() as u64 != len {return Err(BAD)}
        let valid = match kind {
            "png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
            "jpeg" => bytes.starts_with(b"\xff\xd8\xff"),
            "webp" => bytes.starts_with(b"RIFF") && &bytes[8..12]==b"WEBP",
            "gif" => bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a"),
            _ => false,
        };
        if !valid {return Err(BAD)}
        remaining -= len;
        let url = format!("data:image/{kind};base64,{}",STANDARD.encode(bytes));
        out.push(json!({"type":"image_url","image_url":{"url":url}}));
    }
    Ok(out)
}

pub async fn attach(c: &V,server: &V,messages: &mut [V]) -> Result<()> {
    let active = rows(&c["messages"]).iter().rev().filter(|v|provider::usable(v));
    let Some((index,item)) = active.take(messages.len().saturating_sub(1)).enumerate().find(|(_,m)|
        m["role"]=="user" && !rows(&m["imagePaths"]).is_empty()) else {return Ok(())};
    let cwd = text(&c["cwd"]).to_owned();
    let paths = item["imagePaths"].clone();
    let images = spawn_blocking(move||encode(&cwd,rows(&paths))).await.map_err(|_|IO)?;
    if index>0 && images.is_err() {return Ok(())}
    let images = images?;
    let model = text(&c["account"]);
    if !network::vision(server,model).await? {
        if index>0 {return Ok(())}
        return Err(bad("이미지 입력을 지원하는 모델을 선택하세요."))
    }
    let i = messages.len()-1-index;
    let mut content = vec![json!({"type":"text","text":messages[i]["content"]})];
    content.extend(images);
    messages[i]["content"] = V::Array(content);
    Ok(())
}
