use super::*;
fn raw(v:&V)->Result<String>{
    if v.is_null(){return Ok(String::new())}
    if v.is_number(){return Ok(v.to_string())}
    Ok(v.as_str().ok_or(INVALID)?.trim().to_ascii_lowercase())
}
fn number(s:&str)->Result<f64>{
    if s.is_empty()||!s.bytes().all(|b|b.is_ascii_digit()||b==b'.'){return Err(INVALID)}
    s.parse::<f64>().ok().filter(|v|v.is_finite()&&*v>=0.0).ok_or(INVALID)
}
pub(super) fn memory(v:&V)->Result<u64>{
    let s=raw(v)?;
    if s.is_empty(){return Ok(0)}
    let i=s.find(|c:char|!c.is_ascii_digit()&&c!='.').unwrap_or(s.len());
    let scale=match s[i..].trim(){"m"|"mb"|"mib"=>1.0,""|"g"|"gb"|"gib"=>1024.0,_=>return Err(INVALID)};
    let val=(number(&s[..i])?*scale).round() as u64;
    if val>u32::MAX.into(){return Err(INVALID)}
    Ok(val)
}
pub(super) fn duration(v:&V)->Result<u64>{
    let s=raw(v)?;
    let n=if let Some((h,m))=s.split_once('h'){
        let h=number(h)?*60.0;
        h+if m.trim().is_empty(){0.0}else{number(m.trim().strip_suffix('m').ok_or(INVALID)?)?}
    }else{number(s.strip_suffix('m').unwrap_or(&s))?};
    let mins=n.round() as u64;
    if !(1..100_000_000_000).contains(&mins){return Err(INVALID)}
    Ok(mins)
}
pub(super) fn until(v:&V,t:&V,now:u64)->Result<u64>{
    let (h,m)=text(v).split_once(':').ok_or(INVALID)?;
    if !(1..=2).contains(&h.len())||m.len()!=2||![h,m].iter().all(|s|s.bytes().all(|b|b.is_ascii_digit())){return Err(INVALID)}
    let h=h.parse::<i64>().map_err(|_|INVALID)?;
    let m=m.parse::<i64>().map_err(|_|INVALID)?;
    if h>23||m>59{return Err(INVALID)}
    let offset=crate::local_time::offset().ok_or(IO)?*60000;
    let local=now as i64-offset;
    let mut end=local-local.rem_euclid(86400000)+(60*h+m)*60000+offset;
    if end<now as i64-60000{end+=86400000}
    Ok((end as u64).saturating_sub(t["grantedAt"].as_u64().unwrap_or(now)).saturating_add(30000).div_euclid(60000).max(1))
}
