use super::*;
static MESSENGER:LazyLock<Regex>=LazyLock::new(||Regex::new(r"(?i)메시지|댓글|답장|채팅|message|comment|reply|chat|com\.(kakao|whatsapp|discord|facebook|slack|instagram)|org\.telegram|jp\.naver\.line|messaging|android\.(gm|mail|email)").unwrap());
pub(in super::super) fn action(o:&V,op:&str,b:&V)->Result<V>{
    screen(o)?;
    if danger(text(&b["label"]))||b["force"]==true||b.get("risk").is_some_and(|v|v!="none"){return Err(BLOCKED)}
    let els=rows(&o["elements"]);
    let field=els.iter().find(|e|e["editable"]==true&&e["focused"]==true);
    match op{
        "tap"|"longpress"=>target::point(o,b),
        "swipe"=>{
            if els.iter().any(|e|danger(&label(e))){return Err(BLOCKED)}
            let dir=text(&b["dir"]);
            if !matches!(dir,"up"|"down"|"left"|"right"){return Err(INVALID)}
            Ok(json!({"dir":dir}))
        }
        "text"=>{
            let s=text(&b["text"]);
            if field.is_none()||s.is_empty()||s.len()>1000||s.contains(char::is_control)||danger(s)||
                s.bytes().all(|c|c.is_ascii_digit())&&s.len()>3{return Err(BLOCKED)}
            Ok(json!({"text":s}))
        }
        "key"=>{
            let key=text(&b["key"]);
            if key=="enter"{
                let f=field.ok_or(BLOCKED)?;
                if MESSENGER.is_match(text(&o["foreground"]))||MESSENGER.is_match(&label(f))||
                    els.iter().any(|e|danger(&label(e))){return Err(BLOCKED)}
            }else if !matches!(key,"home"|"back"|"recents"|"del"|"tab"|"up"|"down"|"left"|"right"){return Err(INVALID)}
            Ok(json!({"key":key}))
        }
        _=>Err(DENY)
    }
}
