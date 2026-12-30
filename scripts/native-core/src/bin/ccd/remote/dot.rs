use super::*;
mod display;
const USAGE:&str="ccd dot status|list|read|messages|send|ask|sessions|share|unshare|allow|deny|guide";
async fn post(c:&Client,p:&str,v:V)->Result<V>{
    c.post(&format!("/api/dots/{p}"),v).await
}
pub(crate) async fn dot(c:&Client,a:&Args)->Result<()>{
    let op=a.pos(1);
    let id=a.pos(2);
    let v=match op{
        ""|"status"=>c.get("/api/dots/status").await?,
        "list"|"ls"=>post(c,"list",json!({})).await?,
        "guide"=>c.get("/api/dots/guide").await?,
        "read"|"messages"=>{
            let q=a.or("dot",id);
            let mut b=json!({"limit":a.limit(10)?.min(32)});
            if !q.is_empty(){
                let data=post(c,"list",json!({})).await?;
                let mut found=list(&data["dots"]).iter().filter(|v|v["id"]==q||text(&v["name"]).to_lowercase()==q.to_lowercase());
                let row=found.next().ok_or("Dot을 찾지 못했습니다.")?;
                if found.next().is_some(){return Err("동일한 이름입니다. Dot ID를 지정하세요.".into())}
                b["dotId"]=row["id"].clone()
            }
            post(c,"messages",b).await?
        }
        "send"|"ask"=>{
            let s=a.words.get(2..).unwrap_or_default().join(" ");
            if s.trim().is_empty(){return Err(USAGE.into())}
            let term=a.or("session",a.get("term")).trim_start_matches("t:");
            if a.has("handoff"){
                if term.is_empty(){return Err("--handoff에는 --session t:<id>가 필요합니다.".into())}
                post(c,"handoff-session",json!({"termId":term,"note":s,"replyBack":true})).await?
            }else{
                let mut b=json!({"message":s});
                if !term.is_empty()&&(op=="ask"||a.has("reply-back")){b["replyTermId"]=term.into()}
                post(c,"send",b).await?
            }
        }
        _=>display::control(c,a).await?
    };
    output(a,&v,&display::show(op,&v));
    Ok(())
}
