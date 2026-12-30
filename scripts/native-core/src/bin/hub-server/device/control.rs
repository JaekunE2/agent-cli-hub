use super::*;
mod pc;

const BUTTONS:&[(&str,&str,u16,u16)]=&[
    ("play","재생 / 일시정지",179,85),("next","다음 곡",176,87),("prev","이전 곡",177,88),
    ("up","볼륨 +",175,24),("down","볼륨 −",174,25),("mute","음소거 전환",173,164),
    ("home","홈",0,3),("back","뒤로",0,4),("recent","최근 앱",0,187),("status","PC 상태 확인",0,0),
];
static PROFILE:LazyLock<Mutex<V>>=LazyLock::new(||Mutex::new(json!({"word":"","portrait":""})));
fn sync(b:&V)->Result<V>{
    static IGNORE:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(r"[\s\pP]").unwrap());
    let word=b["word"].as_str().filter(|s|s.encode_utf16().count()<=30&&
        !s.chars().any(char::is_control)&&IGNORE.replace_all(s,"").chars().count()>=2).ok_or(INVALID)?;
    let img=b.get("portrait").map_or(Some(""),V::as_str).ok_or(INVALID)?;
    let raw=img.trim_end_matches('=');
    if img.len()>50000||img.len()-raw.len()>2||!raw.bytes().all(|c|c.is_ascii_alphanumeric()||b"+/".contains(&c)){
        return Err(INVALID)
    }
    *PROFILE.lock().map_err(|_|LIMIT)?=json!({"word":word,"portrait":img});
    Ok(json!({"ok":true}))
}
pub(super) fn apply(b:&V)->Result<V>{
    let phone=match b["target"].as_str(){Some("phone")=>true,Some("pc")=>false,_=>return Err(INVALID)};
    let action=b["action"].as_str().ok_or(INVALID)?;
    if !phone{
        if action=="sync"{return sync(b)}
        if action=="profile"{return Ok(PROFILE.lock().map_err(|_|LIMIT)?.clone())}
        if !b["id"].is_null()&&b["id"]!=""{return Err(INVALID)}
    }
    let mut buttons=BUTTONS.iter().filter(|(a,_,p,d)|if phone{*d!=0}else{*p!=0||*a=="status"});
    if action=="list"{
        let controls=buttons.map(|(a,l,_,_)|json!({"action":a,"label":l})).collect::<Vec<_>>();
        return Ok(json!({"controls":controls,"devices":if phone{adb::phones()?}else{vec![]}}))
    }
    let (_,label,vk,key)=buttons.find(|b|b.0==action).ok_or(INVALID)?;
    if phone{adb::press(b["id"].as_str().ok_or(INVALID)?,*key)?}
    else if action=="status"{return pc::status()}
    else{pc::press(*vk)?}
    Ok(json!({"ok":true,"message":format!("{label} 입력 전송됨")}))
}
