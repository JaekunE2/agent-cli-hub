use super::*;
#[cfg(test)]mod tests;
mod query;
mod output;
mod send;
pub(super) use query::query;
pub(super) use send::deliver;
static SLOTS:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(3);
const OFFLINE:Error=(Code::BAD_GATEWAY,"Dots CLI 연결과 로그인을 확인하세요.");
const BUSY:Error=(Code::TOO_MANY_REQUESTS,"다른 Dots 요청이 진행 중입니다.");
struct Target{home:String,dot:String,key:String}
pub(super) fn default_identity()->Result<String>{Ok(target(&json!({}))?.key)}
fn target(b:&V)->Result<Target>{
    if ["codexHome","dotId"].iter().any(|k|b.get(*k).is_some_and(|v|!v.is_string())){return Err(INVALID)}
    let a=profiles::choose(b)?;
    let home=text(&a["codexHome"]);
    let mut dot=text(&b["dotId"]);
    if dot.is_empty(){dot=text(&a["defaultDotId"])}
    if !dot.is_empty()&&(!profiles::code(dot)||dot.starts_with('-')){return Err(INVALID)}
    let path=profiles::checked(home)?.join("auth.json");
    let m=plain(&path).filter(|m|m.is_file()&&m.len()>10).ok_or(LOGIN)?;
    // Never open authentication material. Refresh the delivery binding when its stamp changes.
    let stamp=(m.len(),m.modified().map_err(|_|LOGIN)?,m.created().ok());
    let identity=json!([home,dot,format!("{stamp:?}")]);
    let key=crate::hex(&Sha256::digest(identity.to_string()))[..24].to_string();
    Ok(Target{home:home.into(),dot:dot.into(),key})
}
fn command(t:&Target)->Result<Command>{
    let exe=profiles::bin("chatgpt-dot-cli")?;
    if !profiles::clean(&exe){return Err((Code::SERVICE_UNAVAILABLE,"chatgpt-dot-cli 설치를 확인하세요."))}
    let mut c=Command::new(exe);
    ssh::run::isolate(&mut c);
    c.env_remove("SSH_AUTH_SOCK").env("CODEX_HOME",&t.home).env("PYTHONUTF8","1").current_dir(&t.home);
    Ok(c)
}
fn invoke(c:Command,data:Option<Vec<u8>>,timeout:u64)->Result<String>{
    let _g=SLOTS.try_acquire().map_err(|_|BUSY)?;
    ssh::run::prepared(c,data,timeout,2<<20).map_err(|_|OFFLINE)
}
fn add_dot(c:&mut Command,t:&Target){
    if !t.dot.is_empty(){c.arg("--dot-id").arg(&t.dot);}
}
