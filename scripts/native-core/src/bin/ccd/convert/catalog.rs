use super::*;
pub(super) fn tools()->Result<Vec<V>>{
    let raw=read_output(&root()?.join("jelly/out/tools.json"),16*1024*1024)?;
    let data:V=serde_json::from_slice(&raw).map_err(|_|FAIL)?;
    let part=|s:&str|!s.is_empty()&&s.bytes().all(|b|b.is_ascii_lowercase()||b.is_ascii_digit()||b==b'-');
    let list=rows(&data["tools"]).iter()
        .filter(|t|text(&t["id"]).split_once('/').is_some_and(|(x,y)|part(x)&&part(y)))
        .cloned().collect::<Vec<_>>();
    if list.is_empty(){return Err(FAIL)}
    Ok(list)
}
pub(super) fn find(a:&Args)->Result<V>{
    let engine=a.pos(2);
    let query=a.pos(3).to_lowercase();
    let start=if a.words.len()<=4{0}else{
        if !a.pos(4).bytes().all(|x|x.is_ascii_digit()){return Err(BAD)}
        a.pos(4).parse::<usize>().map_err(|_|BAD)?
    };
    if a.words.len()>5{return Err(BAD)}
    let list=match engine{
        "jelly"=>tools()?,
        "filee"=>rows(&engine::formats(&exe()?,"")?["formats"]).to_vec(),
        _=>return Err(BAD)
    };
    let mut matches=0;
    let mut items=vec![];
    for t in &list{
        let tags=t.get("extensions").unwrap_or(&t["keywords"]);
        let source=["id","category","title","name"].map(|k|text(&t[k])).into_iter()
            .chain(rows(tags).iter().map(text)).collect::<Vec<_>>().join(" ");
        if !source.to_lowercase().contains(&query){continue}
        if matches>=start&&items.len()<30{
            items.push(if engine=="jelly"{
                json!({"id":t["id"],"title":t["title"],"input":t["accepts"]["kinds"],"output":t["produces"]["kinds"]})
            }else{t.clone()})
        }
        matches+=1;
    }
    let next=start.saturating_add(30);
    Ok(json!({"engine":engine,"total":list.len(),"matches":matches,"next":(next<matches).then_some(next),"items":items}))
}
