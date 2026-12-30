use super::*;
use base64::{Engine,engine::general_purpose::STANDARD};
const LIMIT:usize=4*1024*1024;
const SIZE:&str="첨부 파일과 입력 크기를 확인하세요.";

pub(crate) fn prompt(a:&Args,start:usize)->Result<String>{
    use std::io::IsTerminal;
    let mut result=a.words[start..].join(" ");
    if a.has("file"){
        for name in a.need("file")?.split(',').map(str::trim){
            let data=store::attachment(name,LIMIT.saturating_sub(result.len()))?;
            if data.contains(&0){return Err("UTF-8 텍스트 파일만 사용할 수 있습니다.".into())}
            let value=std::str::from_utf8(&data).map_err(|_|"UTF-8 텍스트 파일만 사용할 수 있습니다.")?;
            result.push_str(&format!("\n\n--- {name} ---\n{value}"));
        }
    }
    let stdin=std::io::stdin();
    if !stdin.is_terminal(){
        let mut data=String::new();
        stdin.lock().take((LIMIT+1).saturating_sub(result.len()) as u64)
            .read_to_string(&mut data).map_err(|_|SIZE)?;
        if !data.trim().is_empty(){result.push_str("\n\n");result.push_str(&data)}
    }
    if result.len()>LIMIT{return Err(SIZE.into())}
    if result.trim().is_empty(){return Err("ccd llm 질문 [--model 모델] [--file 파일] [--image 사진]".into())}
    Ok(result)
}

pub(super) fn images(a:&Args,body:&mut V)->Result<()>{
    let msg=body["messages"].as_array_mut().and_then(|v|v.last_mut()).ok_or(SIZE)?;
    let mut parts=vec![json!({"type":"text","text":msg["content"]})];
    let mut left=16*1024*1024;
    for name in a.need("image")?.split(',').map(str::trim){
        if parts.len()>8{return Err(SIZE.into())}
        let kind=match name.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str(){
            "jpeg"|"jpg"=>"jpeg","webp"=>"webp","gif"=>"gif","png"=>"png",
            _=>return Err("PNG, JPEG, GIF, WebP 이미지를 사용하세요.".into())
        };
        let data=store::attachment(name,left)?;
        if data.is_empty(){return Err(SIZE.into())}
        left-=data.len();
        let url=format!("data:image/{kind};base64,{}",STANDARD.encode(data));
        parts.push(json!({"type":"image_url","image_url":{"url":url}}));
    }
    msg["content"]=V::Array(parts);
    Ok(())
}
