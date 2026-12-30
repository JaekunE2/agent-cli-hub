use super::*;
use std::io::{IsTerminal,Read};
const BASE:&str="/api/plugins/requests";
mod view;
fn read(a:&Args,from:usize)->Result<String>{
    let mut value=a.words.get(from..).unwrap_or_default().join(" ");
    let stdin=std::io::stdin();
    if value.trim().is_empty()&&!stdin.is_terminal(){
        stdin.lock().take(100001).read_to_string(&mut value).map_err(|_|"입력을 읽지 못했습니다.")?;
    }
    if value.len()>100000{return Err("입력 크기를 줄여 주세요.".into())}
    Ok(value.trim().into())
}
pub(super) async fn run(c:&Client,a:&Args)->Result<()>{
    let sub=a.pos(1);
    if matches!(sub,""|"ls"|"list"|"show"|"prompt"|"next"){return view::run(c,a).await}
    let user=if c.term.is_empty(){"cli".into()}else{format!("t:{}",c.term)};
    let id=a.pos(2);
    let by=a.or("by",&user);
    let (op,b)=match sub{
        "add"=>("add",json!({"title":a.get("title"),"text":read(a,2)?,
            "type":a.or("type","other"),"source":a.or("source",by)})),
        "sync"=>("sync",json!({})),
        _ if id.is_empty()=>return Err("요청 번호를 입력하세요.".into()),
        "dispatch"=>{
            if !c.term.is_empty()&&a.get("to")==format!("t:{}",c.term){return Err("현재 세션에는 입력할 수 없습니다.".into())}
            ("dispatch",json!({"id":id,"to":a.get("to"),"cwd":a.get("cwd"),"agent":a.get("agent")}))
        }
        _=>{
            let status=match sub{
                "claim"=>"doing","note"=>"","done"=>"done","block"=>"blocked","drop"=>"dropped","reopen"=>"open",
                _=>return Err("ccd requests ls|show|add|claim|note|done|block|drop|reopen|dispatch|sync".into())
            };
            ("update",json!({"id":id,"status":status,"note":read(a,3)?,"by":by}))
        }
    };
    let result=c.post(&format!("{BASE}/{op}"),b).await?;
    let row=&result["item"];
    let display=match op{
        "sync"=>format!("변경된 요청 {}개",list(&result["changed"]).len()),
        "dispatch"=>format!("{} → {} · {}",text(&row["id"]),text(&result["target"]),
            if result["sent"]==true{"전송 접수"}else{"전송 안 됨"}),
        _=>view::line(row)
    };
    output(a,&result,&display);
    Ok(())
}
