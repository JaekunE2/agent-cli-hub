use super::*;
use std::sync::LazyLock;
static PRIVATE:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
    "(?is)<external_codex_apps_[^>]*>.*?(?:</external_codex_apps_[^>]*>|$)").unwrap());
pub(super) fn render(id:&str,title:&str,v:&V,remote:bool)->Result<String>{
    let rows=list(&v["messages"]);
    let base=rows.len().saturating_sub(2000);
    let mut heading=format!("# 세션 참조\n- 원본 세션 ID: {id}\n");
    let title=cut(title.lines().next().unwrap_or(""),120);
    if !title.is_empty(){heading.push_str(&format!("- 원본 제목: {title}\n"))}
    if let Some(cwd)=v["cwd"].as_str().filter(|s|!remote&&!s.is_empty()){
        heading.push_str(&format!("- 작업 폴더: {}\n",cut(cwd.lines().next().unwrap_or(""),4096)));
    }
    let agent=cut(text(&v["agent"]).lines().next().unwrap_or(""),120);
    let assistant=format!("이전 에이전트 ({agent})");
    let mut turns=String::new();
    let (mut n,mut total)=(0,0);
    for row in &rows[base..]{
        let who=match text(&row["role"]){"user"=>"사용자 (User)","assistant"=>&assistant,_=>continue};
        let raw=text(&row["text"]);
        if raw.starts_with('⚙'){continue}
        n+=1;
        let cleaned=PRIVATE.replace_all(raw,"");
        let body=cleaned.trim();
        if body.is_empty(){continue}
        if heading.len()+turns.len()+body.len()>LIMIT{return Err(LARGE)}
        turns.push_str(&format!("\n### [{n}. {who}]\n{body}\n"));
        total+=1;
    }
    if total==0{return Err(MISSING)}
    if base>0||v["base"].as_u64().unwrap_or(0)>0{heading.push_str(&format!("- 최근 대화 {total}건\n"))}
    if heading.len()+turns.len()>LIMIT{return Err(LARGE)}
    heading.push_str(&turns);
    Ok(heading)
}
// Never expose a locally generated working-directory header on a relay preview.
pub(super) fn remote(body:&str)->String{
    let mut out=String::new();
    for (i,line) in body.split_inclusive('\n').enumerate(){
        if i>3||!line.starts_with("- 작업 폴더: "){out.push_str(line)}
    }
    out
}
