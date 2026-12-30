use napi_derive::napi;
use serde_json::Value as V;
#[napi_derive::napi]
pub fn claude_limits(raw:String,labels:Vec<String>)->napi::Result<String>{
    if labels.len()!=6{return Err(napi::Error::from_reason("missing usage labels"))}
    let usage=serde_json::from_str(&raw).map_err(|_|napi::Error::from_reason("invalid usage data"))?;
    Ok(V::Array(crate::claude_limits::collect(&usage,&labels)).to_string())
}

#[napi]
pub fn review_rank(value: String) -> i32 {
    crate::rank::review_rank(value)
}

// Return a locale-independent key. Translation stays in the caller.
#[napi]
pub fn usage_bucket(kind:String,group:String,scope:String)->String{
    crate::claude_limits::usage_bucket(kind,group,scope)
}

#[napi]
pub fn disconnected_owner(pid_zero: bool, started: f64, output: f64, now: f64) -> bool {
    pid_zero
        && started > 0.0
        && now - started >= 15000.0
        && (output == 0.0 || now - output >= 15000.0)
}

#[napi]
pub fn cpu_percent(before: f64, after: f64, elapsed: f64, cores: u32) -> Option<f64> {
    if ![before, after, elapsed].iter().all(|x| x.is_finite())
        || before < 0.0 || after < before || elapsed <= 0.0 || cores == 0 {
        return None;
    }
    let pct = (after - before) / 1e7 / elapsed / f64::from(cores) * 100.0;
    Some((pct.min(100.0) * 10.0).round() / 10.0)
}


