use super::*;
mod profile;
mod channel;
mod limits;
const AGAIN:&str="사용 결과를 확인하지 못했습니다. 같은 요청 번호로 재시도하세요.";
const READ:&str="account/rateLimits/read";
static USING:Mutex<Vec<String>>=Mutex::new(Vec::new());
struct Lease(String);
impl Drop for Lease{
    fn drop(&mut self){
        if let Ok(mut set)=USING.lock(){set.retain(|email|email!=&self.0)}
    }
}
fn consume(b:&V)->Result<V>{
    let key=text(&b["idempotencyKey"]);
    if b["confirmed"]!=true{return Err("티켓 사용 확인이 필요합니다.")}
    if !(16..=128).contains(&key.len())||!key.bytes().all(|c|c.is_ascii_alphanumeric()||c==b'-'){
        return Err("유효한 요청 번호가 필요합니다.")
    }
    let mut args=json!({"idempotencyKey":key});
    if let Some(credit)=b.get("creditId"){
        if text(credit).trim().is_empty()||text(credit).len()>512||text(credit).chars().any(char::is_control){
            return Err("잘못된 티켓 ID입니다.")
        }
        args["creditId"]=credit.clone()
    }
    Ok(args)
}
pub(super) fn run(b:&V,post:bool)->Result<V>{
    let args=post.then(||consume(b)).transpose()?;
    let (home,account)=profile::resolve(text(&b["account"]))?;
    let email=text(&account["email"]).to_lowercase();
    let _lease=if post{
        let mut set=USING.lock().map_err(|_|IO)?;
        if set.contains(&email){return Err("이 계정의 사용 요청이 이미 진행 중입니다.")}
        set.push(email.clone());
        Some(Lease(email.clone()))
    }else{None};
    let mut c=channel::open(home,&email)?;
    if let Some(args)=args{
        let v=c.call("account/rateLimitResetCredit/consume",args).map_err(|_|AGAIN)?;
        if !matches!(text(&v["outcome"]),"reset"|"alreadyRedeemed"|"nothingToReset"|"noCredit"){return Err(AGAIN)}
        let r=c.call(READ,json!({})).map(limits::clean);
        return Ok(json!({"ok":true,"account":account,"outcome":v["outcome"],"limits":r.as_ref().ok(),
            "refreshError":r.as_ref().err()}))
    }
    let mut out=limits::clean(c.call(READ,json!({}))?);
    out["ok"]=true.into();
    out["account"]=account;
    Ok(out)
}
