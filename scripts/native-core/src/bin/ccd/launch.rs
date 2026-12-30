use super::*;
mod parent;
mod group;
pub(super) async fn run(c:&Client,a:&Args)->Result<()>{
    let kind=match a.pos(1){""=>"claude",s=>s};
    if !matches!(kind,"claude"|"codex"|"agy"|"cursor"|"cmd"|"pwsh"|"powershell"){
        return Err("지원하지 않는 터미널입니다.".into())
    }
    if a.has("fast")&&a.has("no-fast"){return Err("--fast와 --no-fast는 동시에 사용할 수 없습니다.".into())}
    if (a.has("fast")||a.has("no-fast"))&&kind!="codex"{return Err("Fast는 Codex에서만 지정할 수 있습니다.".into())}
    let mut b=json!({"kind":kind,"cwd":a.cwd()?,"skipPermissions":false,"launchId":uuid()?});
    for k in ["resume","model","effort","account","title"]{if a.has(k){b[k]=json!(a.need(k)?)}}
    if a.get("account")=="auto"{
        if kind!="claude"{return Err("자동 계정 선택은 Claude 전용입니다.".into())}
        let r=c.get("/api/switch/candidates?id=").await?;
        let best=list(&r["candidates"]).iter().find(|v|v["best"]==true&&v["usable"]!=false);
        b["account"]=json!(best.map_or("default",|v|text(&v["id"])))
    }
    parent::bind(c,a,&mut b).await?;
    if a.has("fast"){b["serviceTier"]="fast".into()}
    if a.has("no-fast"){b["serviceTier"]="default".into()}
    let group=group::find(c,a).await?;
    let mut row=c.post("/api/term/new",b).await?;
    let id=row["id"].as_str().ok_or("터미널 ID가 없습니다.")?.to_owned();
    if let Some(g)=group{group::assign(c,&mut row,&id,&g).await}
    if a.has("json"){print(&row)}else{
        println!("t:{id}  {}  [{}]",text(&row["title"]),text(&row["cwd"]));
        if let Some(msg)=row["groupWarning"].as_str(){eprintln!("{msg}")}
        if matches!(kind,"codex"|"claude"){terminal::ready(c,&row).await?}
    }
    Ok(())
}
pub(crate) fn uuid()->Result<String>{
    let mut bytes=[0u8;16];
    getrandom::fill(&mut bytes).map_err(|_|"요청 ID 생성 실패")?;
    bytes[6]=(bytes[6]&15)|64;
    bytes[8]=(bytes[8]&63)|128;
    let s=hex(&bytes);
    Ok(format!("{}-{}-{}-{}-{}",&s[..8],&s[8..12],&s[12..16],&s[16..20],&s[20..]))
}
