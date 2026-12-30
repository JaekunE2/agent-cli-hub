use crate::{read::Cache,gateway_http::Params};
use serde_json::{Value,json};
impl Cache{
    pub(super) fn fill(&self,data:&mut Value,agent:&str,q:&Params,at:u64){
        let n=q.get("lines").and_then(|s|s.parse::<usize>().ok()).unwrap_or(60).min(1000);
        data["ok"]=json!(true);
        data["agent"]=json!(agent);
        data["lastInputAt"]=json!(at);
        data["lines"]=json!(&self.lines[self.lines.len().saturating_sub(n)..]);
        if !q.get("input").is_some_and(|s|s=="1"){return}
        if matches!(agent,"codex"|"claude"){data["answerStream"]=json!(true)}
        if let Some(parser)=&self.parser{
            let screen=parser.screen();
            let mut rows:Vec<_>=screen.rows(0,screen.size().1.get()).collect();
            if agent=="claude"{crate::composer::strip(screen,&mut rows)}
            while rows.len()>1&&rows.last().is_some_and(|l|l.trim().is_empty()){rows.pop();}
            data["inputLines"]=json!(&rows[rows.len().saturating_sub(n)..]);
        }
    }
}
