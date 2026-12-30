use super::*;
mod workspace;
mod tools;
mod policy;
mod approved;
pub(super) use policy::Policy;
#[path="../../hub-server/redaction.rs"]
mod redaction;

pub(super) async fn run(a:&Args,policy:Policy,dir:&Path,server:&network::Endpoint,mut body:V)->Result<()>{
    let max=if a.has("steps"){a.number("steps")?}else{24};
    if !(1..=64).contains(&max){return Err("--steps는 1~64 사이로 지정하세요.".into())}
    let instructions=policy.message(dir)?;
    body["stream"]=json!(false);
    body["tools"]=policy.specs.clone();
    let msgs=body["messages"].as_array_mut().ok_or(output::INCOMPLETE)?;
    msgs.insert(0,json!({"role":"system","content":instructions}));
    let mut available=64usize;
    let mut used=0;
    let mut last=V::Null;
    let mut repeats=0;
    for i in 0..=max{
        let finish=i==max||used>=448*1024||repeats>=2||available==0;
        if finish{
            body.as_object_mut().ok_or(output::INCOMPLETE)?.remove("tools");
            body["messages"].as_array_mut().ok_or(output::INCOMPLETE)?.push(json!({
                "role":"user","content":"Summarize verified findings. No more tool calls."}));
        }
        let result=server.fetch("/api/chat",Some(&body)).await?;
        let msg=&result["message"];
        if result["done"]!=true||!matches!(text(&result["done_reason"]),""|"stop"|"tool_calls"){
            return Err(output::INCOMPLETE.into())
        }
        let calls=list(&msg["tool_calls"]);
        if calls.is_empty(){
            let mut reply=output::Reply::default();
            reply.write(text(&msg["content"]),a)?;
            return reply.finish(a,&result)
        }
        if finish||calls.len()>available||calls.len()>8||msg.to_string().len()>65536{
            return Err("도구 호출 한도를 확인하세요.".into())
        }
        available-=calls.len();
        if last==msg["tool_calls"]{repeats+=1}
        else{last=msg["tool_calls"].clone();repeats=0}
        used+=last.to_string().len();
        let messages=body["messages"].as_array_mut().ok_or(output::INCOMPLETE)?;
        messages.push(json!({"role":"assistant","content":"","tool_calls":calls}));
        for call in calls{
            let row=policy.execute(&call["function"])?;
            if !a.has("quiet"){eprintln!("[llm] {}",text(&row["tool_name"]))}
            used+=text(&row["content"]).len();
            if used>576*1024{return Err("도구 결과가 많습니다. 검색 범위를 좁히세요.".into())}
            messages.push(row);
        }
    }
    Err(output::INCOMPLETE.into())
}
