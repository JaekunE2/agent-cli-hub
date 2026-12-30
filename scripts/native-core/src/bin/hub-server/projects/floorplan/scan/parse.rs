use super::*;
mod routes;
fn layer(file:&str,src:&str,api:bool)->&'static str{
    let name=file.to_lowercase();
    let part=|list:&[&str]|name.split('/').any(|s|list.contains(&s));
    let any=|list:&[&str]|list.iter().any(|s|name.contains(s));
    if part(&["test","tests","__tests__","spec"])||any(&[".test.",".spec."]){"test"}
    else if part(&["doc","docs"]){"docs"}
    else if any(&["package.json","tsconfig","vite.config","webpack","eslint","config."]){"config"}
    else if api||part(&["routes","api","server","controllers","endpoints"]){"api"}
    else if part(&["public","client","frontend","web","ui","views","pages","components","screens","widgets"])||
        any(&[".html",".css",".jsx",".tsx",".vue",".svelte",".astro"]){"ui"}
    else if any(&["sqlite","prisma","schema","model","store","repo","database","storage","migration"])||
        src.contains("writeFileSync")||src.contains("CREATE TABLE"){"data"}
    else{"service"}
}
pub(super) fn file(path:&str,body:&str,size:u64,services:&mut BTreeSet<&'static str>,token:&str)->V{
    let name=path.rsplit('/').next().unwrap_or_default();
    let ext=path.rsplit_once('.').map_or("",|(_,e)|e);
    let (ends,calls)=if ext=="json"{(vec![],vec![])}else{routes::find(body,path,token)};
    let kind=layer(path,body,!ends.is_empty());
    let summary=match kind{
        "test"=>"동작 및 회귀 검증".into(),"docs"=>"설계와 사용 안내".into(),"config"=>"환경 및 실행 설정".into(),
        "data"=>"데이터 저장과 조회".into(),"ui"=>format!("사용자 화면 · API 호출 {}개",calls.len()),
        "api"=>format!("요청 처리 · 엔드포인트 {}개",ends.len()),_=>"핵심 처리 및 공통 기능".into()
    };
    let lines=if body.is_empty(){0}else{body.split('\n').count()};
    let lower=body.to_ascii_lowercase();
    for (tag,keys) in [("Database",["sqlite","prisma","supabase","firebase","mongoose"]),
        ("AI / LLM",["openai","anthropic-ai","gemini","codex","ollama"]),
        ("External Auth / Cloud",["tailscale","oauth","google.com/calendar","auth0","openid"])]{
        if keys.iter().any(|x|lower.contains(x)){services.insert(tag);}
    }
    json!({"id":path,"relPath":path,"name":name,"ext":format!(".{ext}"),"lines":lines,"size":size,
        "layer":kind,"summary":summary,"endpoints":ends,"calls":calls,"imports":[],"importedBy":[],"hasIssue":false})
}
