use super::*;
use std::collections::HashSet;
#[path="data/table.rs"]
mod table;
const LARGE:StatusCode=StatusCode::PAYLOAD_TOO_LARGE;
type Matrix=Vec<Vec<String>>;
fn valid_numbers(value:&V)->bool{
    match value{
        V::Number(n)=>n.as_f64().is_some_and(|v|v.is_finite()&&(v.fract()!=0.||v.abs()<=9007199254740991.)),
        V::Array(a)=>a.iter().all(valid_numbers),
        V::Object(m)=>m.values().all(valid_numbers),
        _=>true
    }
}
fn parse(s:&str)->Result<V>{
    let v:V=serde_json::from_str(s).map_err(|_|BAD)?;
    valid_numbers(&v).then_some(v).ok_or(BAD)
}
fn json_rows(s:&str)->Result<Matrix>{
    let data=parse(s)?;
    let records=data.as_array().ok_or(BAD)?;
    let mut seen=HashSet::new();
    let mut keys=vec![];
    for obj in records{
        for key in obj.as_object().ok_or(BAD)?.keys(){
            if seen.insert(key){keys.push(key.clone())}
        }
        if keys.len().saturating_mul(records.len())>1_000_000{return Err(LARGE)}
    }
    if keys.is_empty(){return Err(BAD)}
    let mut out=vec![keys.clone()];
    for rec in records{
        out.push(keys.iter().map(|key|match rec.get(key){
            Some(V::String(s))=>s.clone(),
            Some(v)=>v.to_string(),None=>String::new()
        }).collect())
    }
    Ok(out)
}
pub(super) fn run(id:&str,src:Vec<Vec<u8>>)->Result<Vec<u8>>{
    let input=src.iter().map(|v|std::str::from_utf8(v).map(|s|s.strip_prefix('\u{feff}').unwrap_or(s)).map_err(|_|BAD))
        .collect::<Result<Vec<_>>>()?;
    let s=input[0];
    let value=match id{
        "join"=>input.join("\n\n"),
        "unique"=>{
            let mut used=HashSet::new();
            s.split('\n').map(|v|v.strip_suffix('\r').unwrap_or(v))
                .filter(|v|used.insert(*v)).collect::<Vec<_>>().join("\n")
        }
        "json-format"=>serde_json::to_string_pretty(&parse(s)?).map_err(|_|BAD)?,
        "json-min"=>parse(s)?.to_string(),
        "json-csv"=>return table::encode(json_rows(s)?),
        _=>return table::convert(id,input)
    };
    Ok(value.into_bytes())
}
