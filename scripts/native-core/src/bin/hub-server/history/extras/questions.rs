use super::*;
use std::sync::LazyLock;
static BLOCK:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
    r"(?is)<external_codex_apps_[^>]*>.*?</external_codex_apps_[^>]*>").unwrap());
pub(in crate::history) struct Question{pub gi:usize,summary:String,ts:String}
fn compact(s:&str)->String{
    let s=if s.contains('<'){BLOCK.replace_all(s,"")}else{std::borrow::Cow::Borrowed(s)};
    let mut out=String::new();
    let mut space=false;
    for ch in s.trim_start().chars(){
        if ch.is_whitespace(){space=true;continue}
        if space{out.push(' ');space=false}
        out.push(ch);
        if out.len()>=560{break}
    }
    out.chars().take(140).collect()
}
impl Question{
    pub(in crate::history) fn new(gi:usize,m:&V)->Option<Self>{
        if m["role"]!="user"{return None}
        let summary=compact(text(&m["text"]));
        Some(Self{gi,summary,ts:text(&m["ts"]).chars().take(50).collect()})
    }
    fn view(&self,edits:&V)->Option<V>{
        let body=edits[self.gi.to_string()]["text"].as_str().map(compact);
        let s=body.as_ref().unwrap_or(&self.summary);
        (!s.is_empty()).then(||json!({"gi":self.gi,"text":s,"ts":self.ts}))
    }
}
pub(super) fn read(q:&Params,rules:&policy::Policy,remote:bool)->Result<V>{
    let id=param(q,"id");
    if rules.hidden.contains(id){return Err(MISSING)}
    let edits=&rules.branches["msgEdits"][id];
    let (total,rows)=if gemini::valid(id){
        let mut p=Params::from([("id".into(),id.into())]);
        p.insert("limit".into(),"2000".into());
        let d=gemini::read(&p,remote,false).ok_or(MISSING)?;
        let msgs=list(&d["messages"]);
        let total=d["total"].as_u64().map_or(msgs.len(),|v|v as usize);
        let first=total.saturating_sub(msgs.len());
        (total,msgs.iter().enumerate().filter_map(|(i,v)|Question::new(first+i,v)?.view(edits)).collect::<Vec<_>>())
    }else{
        if !files::valid(id){return Err(INVALID)}
        let src=catalog::lookup(id).ok_or(MISSING)?;
        let handle=index::get(&src).ok_or(IO)?;
        let mut idx=handle.lock().map_err(|_|IO)?;
        idx.refresh(&src).ok_or(IO)?;
        (idx.positions.len(),idx.questions.iter().filter_map(|v|v.view(edits)).collect())
    };
    let mut out=json!({"ok":true,"total":total,"questions":rows});
    pack(&format!("questions:{id}"),q,&mut out,"questions");
    Ok(out)
}
