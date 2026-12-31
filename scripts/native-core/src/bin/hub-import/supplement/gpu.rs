use super::{V,json,Path};
use axum::http::StatusCode as Code;
type Error=(Code,&'static str);
type Result<T>=std::result::Result<T,Error>;
const BAD:Error=(Code::BAD_REQUEST,"invalid");
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn id(s:&str)->bool{
    !s.is_empty()&&s.len()<=32&&!s.eq_ignore_ascii_case("local")&&
        s.bytes().all(|c|c.is_ascii_alphanumeric()||b"_-".contains(&c))
}
#[path="../../hub-server/remote/registry/validate.rs"] mod validate;
#[allow(dead_code)]
#[path="../../hub-server/remote/credentials.rs"] mod credentials;

pub(super) fn servers(v:V,private:bool)->Result<(V,usize)>{
    let mut list=vec![];
    let mut seen=std::collections::HashSet::new();
    for s in v["servers"].as_array().ok_or(BAD)?{
        if !seen.insert(text(&s["id"]).to_ascii_lowercase()){return Err(BAD)}
        let mut row=json!({});
        for key in ["id","name","ssh","port","workdir","remoteDir","python","remotePaths","remoteExtraPath","enabled","remoteCliEnabled"]{
            if let Some(value)=s.get(key){row[key]=value.clone()}
        }
        if private{
            if let Some(key)=s.get("key"){row["key"]=key.clone()}
        }
        validate::server(&row)?;
        if private&&credentials::exists(s){
            credentials::save(&mut row,&credentials::read(s)?)?;
        }
        list.push(row);
    }
    let n=list.len();
    Ok((json!({"servers":list,"removedIds":[]}),n))
}
