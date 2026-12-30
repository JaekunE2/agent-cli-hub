use super::*;
use regex::Regex;
static HEADER:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r"^\[\[Hub-[a-f0-9]{16}-group-([a-zA-Z0-9_-]+)\|[^\]\r\n]*\]\](?: · \[\[Hub-[a-f0-9]{16}-session-([a-zA-Z0-9_-]+)\|세션\]\])?\r?\n\r?\n").unwrap());
pub(super) struct Links{
    data:std::sync::Arc<V>,pub groups:Vec<V>
}
pub(super) fn load()->Result<Links,String>{
    let data=history::policy::load("session-groups.json").ok_or(BAD)?;
    let groups=data["groups"].as_array().into_iter().flatten().filter_map(|g|{
        let id=g["id"].as_str()?;
        if id.is_empty()||!id.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'-'|b'_')){return None}
        Some(json!({"id":id,"name":g["name"].as_str()?}))
    }).collect();
    Ok(Links{data,groups})
}
fn source(s:&str)->Option<&str>{
    static SOURCE:LazyLock<Regex>=LazyLock::new(||Regex::new(r"(?i)^(?:codex|claude|agy) ([a-z0-9_-]{4,120}) #").unwrap());
    Some(SOURCE.captures(s)?.get(1)?.as_str())
}
impl Links{
    pub(super) fn group<'a>(&'a self,sid:&str,fallback:&str)->(&'a str,&'a str){
        let id=self.data["assignments"][format!("sid:{sid}")].as_str().unwrap_or(fallback);
        self.groups.iter().find(|g|g["id"]==id).map(|g|(text(&g["id"]),text(&g["name"]))).unwrap_or(("_ungrouped","미분류"))
    }
    pub fn prefix(&self,b:&V,key:&str)->String{
        let sid=b["sessionId"].as_str().filter(|s|auto::valid(s)).or_else(||source(text(&b["source"]))).unwrap_or("");
        let term=b["termId"].as_str().map(String::from).unwrap_or_else(||b["termId"].to_string());
        let fallback=self.data["assignments"][format!("term:{term}")].as_str().unwrap_or(text(&b["group"]));
        let (group,name)=self.group(sid,fallback);
        if sid.is_empty()&&group=="_ungrouped"{return String::new()}
        let scope=&key[key.len()-16..];
        let name=name.replace(['|','[',']','\r','\n']," ");
        let mut out=format!("[[Hub-{scope}-group-{group}|{name}]]");
        if !sid.is_empty(){out+=&format!(" · [[Hub-{scope}-session-{sid}|세션]]")}
        out+"\n\n"
    }
}
pub(super) mod parse;
