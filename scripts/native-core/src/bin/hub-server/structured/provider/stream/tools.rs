use super::*;

pub fn append(calls: &mut Vec<V>, parts: &[V]) -> Result<()> {
    for (pos,part) in parts.iter().enumerate() {
        let index = match part.get("index") {
            None => pos,
            Some(v) => v.as_u64().ok_or(FORMAT)? as usize,
        };
        if index >= 6 || index > calls.len() || part.get("type").is_some_and(|s| s!="function") {
            return Err(FORMAT)
        }
        if index==calls.len() {
            calls.push(json!({"id":format!("call_{}",uuid()?),"type":"function",
                "function":{"name":"","arguments":""}}));
        }
        let row = &mut calls[index];
        if !text(&part["id"]).is_empty() {row["id"]=part["id"].clone()}
        let f = &part["function"];
        if !f.is_object() {return Err(FORMAT)}
        for key in ["name","arguments"] {
            if f[key].is_null() {continue}
            let value = &mut row["function"][key];
            let V::String(s) = value else {return Err(FORMAT)};
            if let Some(chunk) = f[key].as_str() {s.push_str(chunk)}
            else if key=="arguments" && f[key].is_object() {s.push_str(&f[key].to_string())}
            else {return Err(FORMAT)}
            if s.len()>65536 || key=="name" && s.len()>80 {return Err(FORMAT)}
        }
    }
    Ok(())
}
