use super::*;
#[path="delta_cli.rs"]
mod delta_cli;
pub(crate) async fn storage(c:&Client,a:&Args)->Result<()>{
    let raw_op=a.pos(1);
    let delta=a.pos(0)=="delta";
    if delta&&(matches!(raw_op,""|"read"|"wait"|"send"|"new"|"stop")||(raw_op=="ls"&&!a.has("node"))){
        return delta_cli::run(c,a).await
    }
    if delta&&raw_op=="nodes"{
        let host=a.or("host",a.or("server","delta"));
        let v=c.get("/api/gpu").await?;
        let mut nodes:Vec<String>=Vec::new();
        for g in list(&v["gpus"]){
            if text(&g["host"])==host{
                let n=text(&g["node"]);
                if !n.is_empty()&&!nodes.iter().any(|x|x==n){nodes.push(n.to_string())}
            }
        }
        if a.has("json"){print(&json!(nodes))}
        else if !a.has("quiet"){for n in &nodes{println!("{n}")}}
        return Ok(())
    }
    let op=if delta&&raw_op=="get"{"fetch"}else{raw_op};
    if !matches!(op,"ls"|"where"|"push"|"stage"|"fetch")||delta&&op=="push"||!delta&&matches!(op,"stage"|"fetch"){
        return Err("ccd nas where|ls|push <폴더> 또는 ccd delta where|ls|stage|fetch|get|nodes <폴더> --node 노드".into())
    }
    if op!="ls"&&a.words.len()<3{return Err("대상 경로가 필요합니다.".into())}
    let mut body=json!({"action":op,"delta":delta,"node":a.get("node"),"dry":a.has("dry"),
        "host":a.or("host","delta"),"exclude":a.get("exclude")});
    if delta&&op!="where"{a.need("node")?;}
    for k in ["max-gib","max-file-gib","rate"]{
        if a.has(k){
            let n=a.need(k)?.parse::<f64>().ok().filter(|n|n.is_finite()&&*n>0.0).ok_or("전송 한도는 양수여야 합니다.")?;
            body[k]=json!(n);
        }
    }
    let paths:Vec<_>=a.words.iter().skip(2).map(Some).chain((a.words.len()==2).then_some(None)).collect();
    let mut result=vec![];
    for p in paths{
        if let Some(path)=p{
            body["path"]=json!(std::path::absolute(path).map_err(|_|"경로를 확인하세요.")?)
        }
        if op=="fetch"{body["dest"]=json!(a.cwd()?)}
        let row=c.post("/api/gpu/storage",body.clone()).await?;
        if !a.has("json")&&!a.has("quiet"){
            println!("{}",text(&row["path"]));
            for name in list(&row["files"]){println!("  {}",text(name))}
            if row["sent"].is_number(){println!("전송 {}개 · 보류 {}개",row["sent"],row["pending"])}
        }
        result.push(row)
    }
    if a.has("json"){print(&json!(result))}
    Ok(())
}
