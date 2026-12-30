use super::*;
pub(super) async fn control(c:&Client,a:&Args)->Result<V>{
    let op=a.pos(1);
    let id=a.pos(2);
    match op{
        "sessions" if a.has("mode")||a.has("cwd")=>{
            let mut b=json!({});
            if a.has("mode"){b["mode"]=a.need("mode")?.into()}
            if a.has("cwd"){b["cwd"]=json!(a.cwd()?)}
            post(c,"sessions/mode",b).await
        }
        "sessions"=>c.get("/api/dots/sessions").await,
        "share"|"unshare"=>{
            let raw=if id.is_empty(){c.term.as_str()}else{id};
            let term=raw.trim_start_matches("t:").parse::<u64>().map_err(|_|USAGE)?;
            post(c,"sessions/share",json!({"term":format!("t:{term}"),"on":op=="share"})).await
        }
        "allow"|"deny" if !id.is_empty()=>post(c,"sessions/decide",json!({"id":id.to_ascii_uppercase(),"ok":op=="allow"})).await,
        _=>Err(USAGE.into())
    }
}
pub(super) fn show(op:&str,v:&V)->String{
    let mut lines=vec![];
    match op{
        "guide"=>return text(&v["guide"]).into(),
        ""|"status"=>{
            let p=&v["progress"];
            lines.push(format!("ChatGPT Dots · {}/{} ({}%)",p["done"],p["total"],p["percent"]));
            for a in list(&v["accounts"]){
                lines.push(format!("{}{} · {}",if a["isDefault"]==true{"* "}else{""},text(&a["label"]),
                    if a["hasAuth"]==true{"인증 파일 확인"}else{"로그인 필요"}))
            }
        }
        "list"|"ls"=>for d in list(&v["dots"]){
            lines.push(format!("{} [{}] {}",text(&d["name"]),text(&d["status"]),text(&d["preview"])))
        }
        "read"|"messages"=>for m in list(&v["messages"]){
            lines.push(format!("[{}] {}\n{}",text(&m["from"]),text(&m["createdAt"]),text(&m["text"])))
        }
        "send"|"ask"=>lines.push(if let Some(w)=v["warning"].as_str(){w.into()}else if text(&v["relayingTo"]).is_empty(){
            "ChatGPT Dot에 전송했습니다.".into()
        }else{format!("ChatGPT Dot에 전송했습니다. 답장 대상 t:{}",text(&v["relayingTo"]))}),
        _=>{
            lines.push(format!("{} · {}",text(&v["mode"]),text(&v["cwd"])));
            for g in list(&v["grants"]){lines.push(format!("{} · {}",text(&g["term"]),text(&g["title"])))}
            for q in list(&v["reqs"]).iter().rev().take(10){lines.push(format!("{} · {} · {}",text(&q["id"]),text(&q["status"]),text(&q["title"])))}
        }
    }
    lines.join("\n")
}
