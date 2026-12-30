use super::*;
pub(super) fn line(it:&V)->String{
    let icon=match text(&it["status"]){"open"=>"○","doing"=>"◐","done"=>"●","blocked"=>"⛔","dropped"=>"✕",_=>"?"};
    format!("{icon} {:<5} {:<10} {:<7} {} {}",text(&it["id"]),text(&it["type"]),text(&it["status"]),
        text(&it["title"]),if it["status"]=="doing"{text(&it["owner"])}else{""})
}
pub(super) async fn run(c:&Client,a:&Args)->Result<()>{
    let mode=a.pos(1);
    let mut id=a.pos(2).to_owned();
    if !matches!(mode,"show"|"prompt"){
        let status=if mode=="next"{"open"}else if a.has("all"){""}else{a.or("status","open,doing,blocked")};
        let r=c.get(&format!("{BASE}?status={}",encode(status))).await?;
        let items=list(&r["items"]);
        if mode!="next"||items.is_empty(){
            let lines=items.iter().map(line).collect::<Vec<_>>().join("\n");
            output(a,&r["items"],if lines.is_empty(){"요청이 없습니다."}else{&lines});
            return Ok(())
        }
        id=text(&items.last().unwrap()["id"]).into()
    }
    if id.is_empty(){return Err("요청 번호를 입력하세요.".into())}
    let cmd=if mode=="next"{"prompt"}else{mode};
    let r=c.get(&format!("{BASE}/{cmd}/{}",encode(&id))).await?;
    if cmd=="prompt"{output(a,&r,text(&r["prompt"]))}
    else{
        let row=&r["item"];
        let mut lines=vec![line(row),text(&row["text"]).into()];
        for n in list(&row["notes"]){
            lines.push(format!("{} {} {} {}",text(&n["at"]),text(&n["by"]),text(&n["status"]),text(&n["text"])))
        }
        output(a,row,&lines.join("\n"))
    }
    Ok(())
}
