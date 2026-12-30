use super::*;
const POINT:&str="화면 입력 좌표를 확인하세요.";
const URL:&str="기기에서 열 HTTP 또는 HTTPS 주소를 입력하세요.";
pub(super) fn dimensions(png:&[u8])->Result<(u32,u32)>{
    if png.len()<24||!png.starts_with(b"\x89PNG\r\n\x1a\n")||&png[12..16]!=b"IHDR"{
        return Err("기기 화면을 읽지 못했습니다.")
    }
    let size=|i|u32::from_be_bytes(png[i..i+4].try_into().unwrap());
    let (w,h)=(size(16),size(20));
    if !(1..=16384).contains(&w)||!(1..=16384).contains(&h){return Err("기기 화면 크기를 확인할 수 없습니다.")}
    Ok((w,h))
}
fn coordinate(v:&V,n:u32)->Result<String>{
    let p=v.as_f64().filter(|p|(0.0..=1.0).contains(p)).ok_or(POINT)?;
    Ok((p*f64::from(n-1)).round().to_string())
}
pub(super) fn command(b:&V,size:Option<(u32,u32)>)->Result<Vec<String>>{
    if b["key"]=="back"{return Ok(vec!["input".into(),"keyevent".into(),"4".into()])}
    if let Some(url)=b.get("url"){
        let raw=url.as_str().filter(|s|s.encode_utf16().count()<=500&&!s.chars().any(char::is_control)).ok_or(URL)?;
        let u=reqwest::Url::parse(raw).map_err(|_|URL)?;
        if !matches!(u.scheme(),"http"|"https")||!u.username().is_empty()||u.password().is_some(){return Err(URL)}
        let quoted=format!("'{}'",u.as_str().replace('\'',"'\\''"));
        return Ok(vec!["am".into(),"start".into(),"-a".into(),"android.intent.action.VIEW".into(),"-d".into(),quoted])
    }
    let (w,h)=size.ok_or(POINT)?;
    if (b.get("width").is_some()||b.get("height").is_some())&&(b["width"]!=w||b["height"]!=h){
        return Err("기기가 회전했습니다. 갱신된 화면에서 다시 입력하세요.")
    }
    let swipe=b.get("x2").is_some()||b.get("y2").is_some();
    let mut args=vec!["input".into(),if swipe{"swipe"}else{"tap"}.into(),coordinate(&b["x"],w)?,coordinate(&b["y"],h)?];
    if swipe{args.extend([coordinate(&b["x2"],w)?,coordinate(&b["y2"],h)?,"300".into()])}
    Ok(args)
}
