use serde_json::{json,Value as V};
use sha2::{Digest,Sha256};

pub fn allowed(name:&str)->bool{
    !name.is_empty()&&name.len()<=64&&name.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'_'|b'-'))
}
pub fn source<'a>(meta:&'a V,name:&str)->Option<&'a str>{
    let file=meta["file"].as_str()?;
    (meta["name"]==name&&
        matches!((meta["language"].as_str()?,file),("python","main.py")|("node","main.js"))&&
        meta["description"].is_string()&&meta["parameters"].is_object()).then_some(file)
}
// Retain the fingerprint used by existing CLI approvals.
pub fn hash(meta:&V,code:&str)->String{
    let env=if meta["venv"].as_str().is_some_and(|s|!s.is_empty()){meta["venv"].clone()}else{V::Null};
    let spec=json!([meta["description"],meta["parameters"],meta["language"],env]);
    let hash=Sha256::new().chain_update(spec.to_string()).chain_update(code.as_bytes()).finalize();
    hash[..8].iter().map(|b|format!("{b:02x}")).collect()
}
pub fn approved(meta:&V,hash:&str)->bool{
    meta["approvedBy"]=="user"&&meta["approvedHash"]==hash
}
