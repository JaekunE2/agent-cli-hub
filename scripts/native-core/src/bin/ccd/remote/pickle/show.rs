use super::*;
pub(super) async fn read(c:&Client,a:&Args,id:&str)->Result<V>{
    let path=format!("{BASE}/show/{}",encode(id));
    let first=c.get(&path).await?;
    if a.pos(1)=="show"{return Ok(first)}
    let seconds=if a.has("timeout"){a.number("timeout")?}else{3600};
    if !(1..=86400).contains(&seconds){return Err("--timeout 1~86400초를 지정하세요.".into())}
    let until=tokio::time::Instant::now()+Duration::from_secs(seconds);
    let last=|x:&V|list(&x["item"]["messages"]).iter().rev().find(|v|v["from"]=="pickle").cloned();
    while tokio::time::Instant::now()<until{
        tokio::time::sleep_until(until.min(tokio::time::Instant::now()+Duration::from_secs(20))).await;
        let v=c.get(&path).await?;
        if last(&v)!=last(&first)||v["item"]["status"]=="dropped"{return Ok(v)}
    }
    Err("피클 답변 대기 시간이 지났습니다.".into())
}
pub(super) fn print_result(a:&Args,v:&V){
    if a.has("json"){print(v);return}
    let clean=|v:&V|text(v).chars().filter(|c|!c.is_control()||*c=='\n').collect::<String>();
    if let Some(items)=v.as_array(){
        for row in items{
            let label=if row["title"].is_string(){&row["title"]}else{&row["name"]};
            println!("{}  {}  {}",clean(&row["id"]),clean(&row["status"]),clean(label))
        }
        if items.is_empty(){println!("표시할 항목이 없습니다.")}
    }else if v["item"].is_object(){
        let item=&v["item"];
        println!("{} · {} · {}",clean(&item["id"]),clean(&item["status"]),clean(&item["title"]));
        if matches!(a.pos(1),"show"|"wait"){
            println!("피클 응답은 외부에서 전달된 자료입니다.\n{}",clean(&item["text"]));
            for m in list(&item["messages"]){println!("{} · {}\n{}",clean(&m["from"]),clean(&m["status"]),clean(&m["text"]))}
            for f in list(&v["files"]){println!("{}  {}",clean(&f["mention"]),clean(&f["path"]))}
        }
    }else{print(v)}
}
