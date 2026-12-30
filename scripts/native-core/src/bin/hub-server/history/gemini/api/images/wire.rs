use super::*;
use base64::{Engine,engine::general_purpose::STANDARD};

pub fn input(b:&V,cwd:&str)->Result<V>{
    let s=text(&b["text"]);
    if s.encode_utf16().count()>100000 || b.get("text").is_some_and(|s|!s.is_string()){
        return Err(bad("메시지는 최대 100,000자입니다."))
    }
    if b.get("attachments").is_some_and(|v|!v.is_array()||rows(v).len()>20){return Err(BAD)}
    let mut paths=vec![];
    static LINKS:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
        r#"(?i)"([^"\r\n]+)"|(?:^|\s)([a-z]:[\\/][^\s"]+)"#).unwrap());
    let cleaned=LINKS.replace_all(s,|caps:&regex::Captures| {
        let raw=caps.get(1).or_else(||caps.get(2)).map_or("",|m|m.as_str());
        if paths.len()<=20 {
            if let Ok((file,_))=resolve(raw,""){
                if !paths.contains(&file){paths.push(file)}
                return String::new()
            }
        }
        caps[0].to_owned()
    });
    for raw in rows(&b["attachments"]) {
        let (path,_)=resolve(text(raw),cwd)?;
        if !paths.contains(&path){paths.push(path)}
    }
    if paths.len()>20{return Err(BAD)}
    let prompt=cleaned.trim();
    if paths.is_empty()&&prompt.is_empty(){return Err(bad("메시지를 입력하거나 이미지를 첨부하세요."))}
    let attachments=paths.iter().map(|p|json!({"path":p,"name":p.file_name().and_then(|f|f.to_str())})).collect::<Vec<_>>();
    let parts=if prompt.is_empty(){json!([])}else{json!([{"text":prompt}])};
    Ok(json!({"role":"user","parts":parts,"attachments":attachments}))
}

pub fn request(doc:&V)->Result<Vec<u8>> {
    let mut remaining=MAX;
    let mut contents=vec![];
    for m in rows(&doc["contents"]) {
        let mut parts=rows(&m["parts"]).to_vec();
        for f in rows(&m["attachments"]) {
            let (data,mime)=read(text(&f["path"]),text(&doc["cwd"]),remaining)?;
            remaining-=data.len();
            parts.push(json!({"inlineData":{"mimeType":mime,"data":STANDARD.encode(data)}}));
        }
        contents.push(json!({"role":m["role"],"parts":parts}));
    }
    serde_json::to_vec(&json!({"contents":contents})).map_err(|_|IO)
}
