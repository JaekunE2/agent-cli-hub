use super::{Dict,LazyLock};
use regex::Regex;
static PART:LazyLock<Regex>=LazyLock::new(||Regex::new(r"<[^<>]*>|^[^<>]*>|<[^<>]*$|\\n|\n").unwrap());
static ATTR:LazyLock<Regex>=LazyLock::new(||Regex::new(r#"(?:=\s*"|^)([^"<>\n]*[가-힣][^"<>\n]*)""#).unwrap());

fn piece(out:&mut String,s:&str,q:u8,attr:bool,d:&Dict){
    let key=s.trim();
    let Some(value)=d.get(key).filter(|_|korean(key))else{out.push_str(s);return};
    out.push_str(&s[..s.len()-s.trim_start().len()]);
    let mut backslash=false;
    let mut chars=value.chars().peekable();
    while let Some(c)=chars.next(){
        if c=='"'&&attr{out.push_str("&quot;");backslash=false;continue}
        if !backslash&&(c==q as char||q==b'`'&&c=='$'&&chars.peek()==Some(&'{')){out.push('\\')}
        out.push(c);
        backslash=c=='\\';
    }
    out.push_str(&s[s.trim_end().len()..]);
}
fn korean(s:&str)->bool{s.chars().any(|c|('가'..='힣').contains(&c))}
pub fn write(out:&mut String,s:&str,q:u8,d:&Dict){
    if !korean(s)||s.contains("|password|passwd|passcode|")
        ||(s.starts_with("(?:")||s.starts_with(")("))&&s.contains("\\\\s"){
        out.push_str(s);
        return
    }
    let mut from=0;
    for m in PART.find_iter(s){
        piece(out,&s[from..m.start()],q,false,d);
        let tag=m.as_str();
        if tag.starts_with('<')&&tag.ends_with('>')&&!tag.contains(['"','\'','='])&&korean(tag){
            piece(out,tag,q,false,d);
        }else{
            let mut start=0;
            for cap in ATTR.captures_iter(tag){
                let a=cap.get(1).unwrap();
                out.push_str(&tag[start..a.start()]);
                piece(out,a.as_str(),q,true,d);
                start=a.end();
            }
            out.push_str(&tag[start..]);
        }
        from=m.end();
    }
    piece(out,&s[from..],q,false,d);
}
