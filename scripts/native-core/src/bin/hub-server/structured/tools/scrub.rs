use super::*;

// Redact raw strings before JSON escaping can hide quoted secret fields.
pub(super) fn result(mut value:V,token:&str)->String{
    sanitize(&mut value,token);
    value.to_string()
}
fn sanitize(value:&mut V,token:&str){
    match value{
        V::Array(a)=>for v in a{sanitize(v,token)},
        V::Object(fields)=>for (k,v) in fields{
            let key=k.to_ascii_lowercase().replace('-',"_");
            if matches!(key.as_str(),"authorization"|"cookie"|"token"|"password"|"passwd"|"api_key"|
                "secret"|"access_token"|"auth_token"|"x_token"){
                *v=json!("[REDACTED]");
            }else{sanitize(v,token)}
        },
        V::String(s)=>*s=crate::redaction::clean(s,token),
        _=>()
    }
}
