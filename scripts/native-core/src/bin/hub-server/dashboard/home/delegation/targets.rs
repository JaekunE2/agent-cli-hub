use super::*;
use crate::structured::reviewer;
pub async fn select(b:&V)->Result<Vec<reviewer::Target>>{
    let config=tokio::task::spawn_blocking(||get("/api/delegation/config",None,false))
        .await.map_err(|_|IO)??;
    let cfg=&config["config"];
    let mut targets=vec![];
    let mut seen=std::collections::HashSet::new();
    if b["apiOnly"]!=true{
        for item in rows(&b["agents"]).iter().chain(b.get("agent")){
            let agent=text(item);
            if !rows(&cfg["allowedAgents"]).contains(item){return Err(StatusCode::FORBIDDEN)}
            if !seen.insert((agent.to_string(),String::new())){continue}
            let cli=reviewer::select(&json!({"reviewerAgent":agent})).await.map_err(|e|e.0)?;
            let settings=cfg.clone();
            let cli=tokio::task::spawn_blocking(move||cli.for_pipeline(&settings))
                .await.map_err(|_|IO)?.map_err(|e|e.0)?;
            targets.push(cli);
        }
    }
    if b["includeApi"]==true||b["apiOnly"]==true{
        for pair in rows(&cfg["afterApi"]).iter().take(8){
            let key=(text(&pair["serverId"]).to_owned(),text(&pair["model"]).to_owned());
            if !seen.insert(key){continue}
            targets.push(reviewer::select(pair).await.map_err(|e|e.0)?);
        }
    }
    if targets.is_empty(){return Err(BAD)}
    Ok(targets)
}
