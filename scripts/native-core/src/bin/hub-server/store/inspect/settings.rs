use super::*;
use std::collections::HashSet;

pub(in super::super) fn default_value(v:&V)->String{
    match v{
        V::Null=>String::new(),
        V::String(s)=>s.chars().take(2000).collect(),
        _=>v.to_string()
    }
}
pub(in super::super) fn validate(settings:&V)->Result<(),String>{
    let list=rows(settings);
    let fields=&list[..list.len().min(40)];
    let mut seen=HashSet::new();
    for field in fields{
        let key=text(&field["key"]).trim();
        if !(2..=64).contains(&key.len())||!key.as_bytes()[0].is_ascii_uppercase()
            ||!key.bytes().all(|c|c.is_ascii_uppercase()||c.is_ascii_digit()||c==b'_')||!seen.insert(key){
            return Err(format!("잘못된 설정 키입니다: {key}"))
        }
        if field["type"]!="select"{continue}
        let mut values=HashSet::new();
        let invalid=||format!("잘못된 선택 옵션입니다: {key}");
        for option in rows(&field["options"]).iter().take(40){
            let value=text(&option["value"]).trim();
            if value.is_empty()||value.encode_utf16().count()>2000||value.contains(['\n','\r','\0'])||!values.insert(value){
                return Err(invalid())
            }
        }
        let default=default_value(&field["default"]);
        if values.is_empty()||(!default.is_empty()&&!values.contains(default.as_str())){return Err(invalid())}
    }
    for field in fields.iter().filter(|v|v["type"]=="cli-account"){
        let source=fields.iter().find(|v|text(&v["key"]).trim()==text(&field["cliSetting"]));
        if !default_value(&field["default"]).is_empty()||!source.is_some_and(|s|
            s["type"]=="select"&&rows(&s["options"]).iter().take(40)
                .all(|o|matches!(text(&o["value"]).trim(),"codex"|"agy"))){
            return Err(format!("잘못된 CLI 계정 설정입니다: {}",text(&field["key"]).trim()))
        }
    }
    Ok(())
}
