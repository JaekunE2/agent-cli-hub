use super::*;
pub(super) const TEXT:[&str;4]=["tier","bqProject","bqTable","gflowProfile"];

pub(super) fn amount(v:&V)->Option<f64>{
    v.as_f64().or_else(||text(v).trim().parse().ok()).filter(|n|n.is_finite()&&*n>=0.)
}
pub(super) fn value<'a>(key:&str,v:&'a V)->Option<&'a str>{
    let s=v.as_str()?.trim();
    if s.len()>256||s.chars().any(char::is_control)||crate::redaction::clean(s,"")!=s{return None}
    let ok=match key{
        "tier"=>matches!(s,""|"pro"|"ultra5"|"ultra20"),
        "gflowProfile"=>!s.contains(['\\','/',':','<','>']),
        _=>s.bytes().all(|b|b.is_ascii_alphanumeric()||b"._-".contains(&b))
    };
    ok.then_some(s)
}
pub(super) fn apply(row:&mut V,args:&V)->Result<()>{
    if args.as_object().ok_or(BAD)?.keys().any(|k|
        !TEXT.contains(&k.as_str())&&!matches!(k.as_str(),"email"|"monthlyUsd")){return Err(BAD)}
    for k in TEXT{if let Some(v)=args.get(k){row[k]=json!(value(k,v).ok_or(BAD)?)}}
    if let Some(v)=args.get("monthlyUsd").filter(|v|*v!=""){
        row["monthlyUsd"]=json!(amount(v).ok_or(BAD)?)
    }else if args.get("tier").is_some(){
        row["monthlyUsd"]=json!(match text(&row["tier"]){"pro"=>10,"ultra5"=>40,"ultra20"=>100,_=>0})
    }
    Ok(())
}
