use super::*;
use std::io::{Read,IsTerminal};
mod manage;
mod phone;
mod show;
const BASE:&str="/api/plugins/pickle";
fn prompt(a:&Args,from:usize)->Result<String>{
    let mut s=a.words.get(from..).unwrap_or_default().join(" ");
    if s.is_empty()&&!std::io::stdin().is_terminal(){
        std::io::stdin().take(80004).read_to_string(&mut s).map_err(|_|"입력 내용을 읽지 못했습니다.")?;
    }
    if s.trim().is_empty()||s.chars().count()>20000{return Err("1~20,000자 내용을 입력하세요.".into())}
    Ok(s.trim().to_owned())
}
async fn post(c:&Client,path:&str,b:V)->Result<V>{c.post(&format!("{BASE}/{path}"),b).await}
pub(crate) async fn pickle(c:&Client,a:&Args)->Result<()>{
    let op=a.pos(1);
    if op=="phone"{return phone::request(c,a).await}
    let id=a.pos(2);
    let me=if c.term.parse::<u64>().is_ok(){format!("t:{}",c.term)}else{"cli".into()};
    let v=match op{
        ""|"ls"|"list"=>{
            let data=c.get(BASE).await?;
            list(&data["items"]).iter().filter(|v|a.has("all")||!matches!(text(&v["status"]),"done"|"dropped")).cloned().collect()
        }
        "files"=>c.get(&format!("{BASE}/files")).await?["files"].clone(),
        "show"|"wait" if !id.is_empty()=>show::read(c,a,id).await?,
        "add"=>post(c,"add",json!({"text":prompt(a,2)?,"title":a.get("title"),"by":me})).await?,
        "say"=>post(c,"say",json!({"text":prompt(a,3)?,"id":id,"by":me})).await?,
        "attach" if !id.is_empty()=>{
            let src=std::path::absolute(id).map_err(|_|"첨부 경로를 확인하세요.")?;
            post(c,"attach",json!({"path":src,"task":a.get("to"),"note":a.get("note"),"by":me})).await?
        }
        "watch"|"unwatch"=>post(c,"watch",json!({"id":id,"term":a.or("to",&me),"on":op=="watch"})).await?,
        "done"|"drop"|"reopen"=>post(c,"status",json!({"id":id,"status":match op{"drop"=>"dropped","reopen"=>"open",_=>"done"}})).await?,
        _=>manage::call(c,a,&me).await?,
    };
    show::print_result(a,&v);
    Ok(())
}
