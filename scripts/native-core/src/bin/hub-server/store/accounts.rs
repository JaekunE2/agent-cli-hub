use super::*;
use serde::{Deserialize,de::IgnoredAny};
mod registry;
mod display;
mod directory;
pub(crate) use directory::relay;
pub(crate) use display::{display_name,remote_id,public_id,resolve};
mod launch;
mod child;
pub(crate) mod profile;
pub(crate) fn configure(agent:&str,id:&str,env:&mut V)->Result<(),Fail>{
    if id.starts_with("agyswap:"){
        return crate::projects::options::login::matches(agent,id).then_some(()).ok_or_else(launch::invalid)
    }
    child::configure(agent,id,env)
}
pub(crate) fn codex_home(id:&str)->Option<std::path::PathBuf>{
    if !valid("codex",id){return None}
    match launch::profile("codex",id).ok()?{launch::Binding::Codex(p)=>Some(p),_=>None}
}
pub(super) use launch::bind;

// Listing and validation need only registry metadata, never the profiles.
#[derive(Deserialize)]
#[serde(rename_all="camelCase")]
struct Account{
    id:Option<String>,label:Option<String>,
    #[serde(rename="type")] kind:Option<String>,
    auth_path:Option<IgnoredAny>,credentials_path:Option<IgnoredAny>,
    token_path:Option<IgnoredAny>,token:Option<IgnoredAny>,
}
impl Account{
    fn provider(&self)->Option<&'static str>{
        match self.kind.as_deref()?{
            "codex" if self.auth_path.is_some()=>Some("codex"),
            "claude" if self.credentials_path.is_some()=>Some("claude"),
            "claude-token" if self.token.is_some()||self.token_path.is_some()=>Some("claude"),
            "gemini"=>Some("agy"),
            _=>None
        }
    }
}
pub(crate) fn choices(agent:&str)->Result<Vec<V>,Fail>{
    if !matches!(agent,"codex"|"claude"|"agy"){return Ok(vec![])}
    Ok(for_agent(agent,&registry::load()?))
}
pub(crate) fn schedule_choices()->impl Fn(&str)->Vec<V>{
    let items=registry::load().unwrap_or_default();
    move|agent|for_agent(agent,&items)
}
fn for_agent(agent:&str,items:&[Account])->Vec<V>{
    let mut accounts=filtered(agent,items);
    if agent=="agy"{
        if let Some(id)=crate::projects::options::login::current(){
            accounts.push(json!({"id":id,"label":"현재 AGY Swap 로그인"}));
        }
    }
    accounts
}
pub(crate) fn candidates()->Result<Vec<V>,Fail>{
    let items=registry::load()?;
    let mut out=vec![];
    for agent in ["claude","codex","agy"]{
        for mut row in filtered(agent,&items){row["agent"]=json!(agent);out.push(row)}
    }
    Ok(out)
}
fn filtered(agent:&str,items:&[Account])->Vec<V>{
    let mut counts=HashMap::new();
    for row in items.iter().filter(|r|r.provider()==Some(agent)){
        if let Some(id)=row.id.as_deref(){*counts.entry(id).or_insert(0usize)+=1}
    }
    items.iter().filter(|r|r.provider()==Some(agent)).enumerate().filter_map(|(i,row)|{
        let id=row.id.as_deref()?;
        if id.is_empty()||id.len()>128||matches!(id,"."|"..")||counts.get(id)!=Some(&1)||
            !id.bytes().all(|c|c.is_ascii_alphanumeric()||b"@._+-".contains(&c))||
            crate::redaction::clean(id,"")!=id{return None}
        let label=row.label.as_deref().map(str::trim).filter(|s|!s.is_empty()&&s.len()<=512&&
            !s.chars().any(char::is_control)&&!s.contains('\\')&&!s.contains("://")&&!s.starts_with('/')&&crate::redaction::clean(s,"")==*s).unwrap_or(id);
        Some(json!({"id":id,"label":display_name(label,id,agent,i)}))
    }).collect()
}
pub(super) fn valid(agent:&str,id:&str)->bool{
    !id.is_empty()&&choices(agent).is_ok_and(|list|list.iter().any(|a|a["id"]==id))
}
pub async fn list(axum::extract::State(h):axum::extract::State<crate::Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    local(&headers)?;
    crate::dashboard::warm_accounts(&h).await;
    directory::list(q,false,true).await
}
