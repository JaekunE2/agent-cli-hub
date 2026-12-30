use super::*;
mod pages;
pub(super) async fn search(c:&Client,a:&Args)->Result<()>{
    let n=a.limit(20)?;
    let query=a.words[1..].join(" ");
    if query.trim().is_empty(){return Err("검색어를 입력하세요.".into())}
    let mut path=format!("/api/search?q={}&auto={}&screens={}",encode(&query),u8::from(a.has("auto")),u8::from(!a.has("no-screens")));
    for k in ["role","cwd","agent"]{if a.has(k){path+=&format!("&{k}={}",encode(a.need(k)?))}}
    let cursor=if a.has("cursor"){a.number("cursor")?}else{0};
    let order=if a.has("order"){a.need("order")?}else{""};
    let r=pages::read(c,&path,n,cursor,order).await?;
    if a.has("json"){print(&r);return Ok(())}
    let sessions=list(&r["sessions"]);
    println!("대화 {}개{}",sessions.len(),if r["ready"]==false{" · 일부 결과"}else{""});
    if let Some(pos)=r["progress"]["cursor"].as_u64(){let order=r["progress"]["order"].as_str().map(|s|format!(" --order {s}")).unwrap_or_default();
        println!("다음 검색에 --cursor {pos}{order} 추가")}
    if r["progress"]["truncated"]==true{println!("긴 대화는 최근 기록에서 검색했습니다.")}
    if let Some(n)=r["progress"]["skipped"].as_u64().filter(|n|*n>0){println!("읽지 못한 대화 {n}개")}
    for s in sessions.iter().take(n){
        println!("[{}] {} [{}]",text(&s["sessionId"]),text(&s["title"]),text(&s["cwd"]));
        for h in list(&s["hits"]){println!("  @{} {}  {}",h["i"],text(&h["role"]),text(&h["snippet"]))}
    }
    for v in list(&r["screens"]){
        println!("c:{} {}",v["id"],text(&v["title"]));
        for h in list(&v["hits"]){println!("  {}",text(&h["text"]))}
    }
    Ok(())
}
pub(super) fn show(v:&V,id:&str,m:&[V],start:usize,n:usize,base:u64,a:&Args)->Result<()>{
    let mut rows=vec![];
    if !a.has("json"){println!("== {id} {} [{}]",text(&v["title"]),text(&v["cwd"]))}
    for (i,row) in m.iter().enumerate().skip(start).take(n){
        let idx=base+i as u64;
        if a.has("json"){
            if !row.is_object(){return Err("대화 응답 형식을 확인하세요.".into())}
            let mut r=row.clone();r["i"]=json!(idx);rows.push(r)
        }else{println!("\n@{idx} {}\n{}",text(&row["role"]),text(&row["text"]))}
    }
    if a.has("json"){print(&json!({"sessionId":id,"title":v["title"],"cwd":v["cwd"],"total":v["total"],"messages":rows}))}
    Ok(())
}

