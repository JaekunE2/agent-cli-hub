use super::*;
pub(super) fn strip(s:&str)->std::borrow::Cow<'_,str>{
    static CSI:LazyLock<Regex>=LazyLock::new(||Regex::new(r"\x1b\[[0-?]*[ -/]*[@-~]").unwrap());
    CSI.replace_all(s,"")
}
pub(super) fn fill(call:&mut Call,failed:bool,out:&str,end:Option<i64>){
    static DATA:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r"(?im)^[ \t]*(?:(?:#|ℹ)\s+(pass|fail|duration_ms)\s+(\d+(?:\.\d+)?)\s*$|Tests\s+(\d+) passed(?:\s*\([^\n]*\))?\s*$|=+\s*(\d+) passed\b|Duration\s+(\d+(?:\.\d+)?)s(?:\s|$))").unwrap());
    static PY:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r"(?im)^[ \t]*=+[^\r\n]*?\b(?:passed|failed|skipped|errors?)\b[^\r\n]*?\bin\s+(\d+(?:\.\d+)?)s(?:\s|$)").unwrap());
    let row=&mut call.row;
    row["failed"]=json!(failed);
    row["count"]=V::Null;
    if let Some((start,finish))=call.started.zip(end).filter(|(a,b)|b>=a){
        row["runMs"]=json!(finish-start);
        if let Some(at)=call.requested.filter(|n|*n<=start){row["waitMs"]=json!(start-at)}
    }
    let (mut passed,mut failures)=(None,None);
    for c in DATA.captures_iter(out).take(16){
        let num=|i:usize|c.get(i).and_then(|m|m.as_str().parse::<u64>().ok());
        match c.get(1).map(|v|v.as_str().to_lowercase()).as_deref(){
            Some("pass")=>passed=num(2),
            Some("fail")=>failures=num(2),
            _=>{
                if passed.is_none(){passed=num(3).or_else(||num(4))}
                if let Some(ms)=c.get(2).or_else(||c.get(5)).and_then(|m|m.as_str().parse::<f64>().ok()){
                    let factor=if c.get(5).is_some(){1000.0}else{1.0};
                    if (0.0..=86400000.0).contains(&(ms*factor)){row["durationMs"]=json!((ms*factor).round() as u64)}
                }
            }
        }
    }
    if row["durationMs"].is_null(){
        if let Some(n)=PY.captures(out).and_then(|m|m[1].parse::<f64>().ok()).filter(|s|(0.0..=86400.0).contains(s)){
            row["durationMs"]=json!((n*1000.0).round() as u64);
        }
    }
    if failed{
        if let Some((n,m))=passed.zip(failures){row["passedCount"]=json!(n);row["failedCount"]=json!(m)}
    }else if let Some(n)=passed.filter(|n|*n>0){row["count"]=json!(n)}
}
