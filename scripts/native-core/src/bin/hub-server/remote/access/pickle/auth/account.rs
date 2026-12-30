use super::*;
static FAILS:Mutex<(u64,u8)>=Mutex::new((0,0));
fn derive(pass:&str,salt:&[u8])->Result<[u8;32]>{
    if salt.len()!=16||pass.len()>1024{return Err(UNAUTHORIZED)}
    let mut hash=[0;32];
    let params=scrypt::Params::new(14,8,1,32).map_err(|_|IO)?;
    scrypt::scrypt(pass.as_bytes(),salt,&params,&mut hash).map_err(|_|IO)?;
    Ok(hash)
}
pub(in crate::remote::access::pickle) fn configure(b:&V)->Result<()>{
    let _guard=WRITE.lock().map_err(|_|IO)?;
    let f=file("login.json")?;
    let mut login=json!({});
    if b["clear"]!=true{
        let user=text(&b["user"]).trim();
        let pass=text(&b["password"]);
        if !(3..=40).contains(&user.len())||!user.bytes().all(|c|
            c.is_ascii_alphanumeric()||b"._@-".contains(&c))||pass.chars().count()<10||pass.len()>1024{return Err(INVALID)}
        let mut salt=[0;16];
        getrandom::fill(&mut salt).map_err(|_|IO)?;
        login=json!({"user":user,"salt":STANDARD.encode(salt),"hash":STANDARD.encode(derive(pass,&salt)?),"sessions":{}});
    }
    f.save(&login)?;
    *FAILS.lock().unwrap()=(0,0);
    Ok(())
}
pub(in crate::remote::access::pickle) fn sign_in(name:&str,pass:&str,session:bool)->Result<String>{
    let _guard=WRITE.try_lock().map_err(|_|LIMIT)?;
    let mut fail=FAILS.lock().map_err(|_|IO)?;
    if now().saturating_sub(fail.0)>=900000{*fail=(now(),0)}
    if fail.1>=5{return Err(LIMIT)}
    let f=file("login.json")?;
    let mut v=f.read()?.ok_or(UNAUTHORIZED)?;
    let salt=STANDARD.decode(text(&v["salt"])).map_err(|_|IO)?;
    let hash=derive(pass,&salt)?;
    if !eq(&STANDARD.encode(hash),text(&v["hash"]))||!eq(name,text(&v["user"])){
        fail.1+=1;
        return Err(UNAUTHORIZED)
    }
    *fail=(0,0);
    if !session{return Ok(String::new())}
    let mut raw=[0u8;32];
    getrandom::fill(&mut raw).map_err(|_|IO)?;
    let key=URL.encode(raw);
    let map=v["sessions"].as_object_mut().ok_or(IO)?;
    map.retain(|_,t|fresh(t));
    if map.len()>=64{return Err(LIMIT)}
    map.insert(URL.encode(Sha256::digest(key.as_bytes())),now().into());
    f.save(&v)?;
    Ok(key)
}
#[cfg(test)]
#[test]
fn synthetic_node_login_compatibility(){
    let expected=[196,237,64,29,232,190,222,185,42,3,231,248,138,24,210,252,110,23,142,40,221,188,61,100,177,102,155,249,50,6,0,245];
    assert_eq!(derive("synthetic-account",&[7;16]).unwrap(),expected);
    assert_eq!(derive("invalid",&[]).unwrap_err(),UNAUTHORIZED)
}
