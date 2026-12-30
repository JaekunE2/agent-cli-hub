use super::*;
mod command;
pub(in crate::history) use command::caption;
use std::sync::{LazyLock,Arc};

#[derive(Default,Clone)]
pub(super) struct State{at:i64,text:Arc<str>,status:String}
impl State{
    pub(super) fn update(&mut self,at:i64,status:&str,body:Option<&str>)->bool{
        if at<self.at||!matches!(status,"active"|"paused"|"blocked"|"complete"|"cleared"){return false}
        self.at=at;
        self.status=status.into();
        if status=="cleared"{self.text=Arc::default()}
        else if let Some(s)=body{
            // Extra space keeps a Hub token crossing the display limit intact for redaction.
            self.text=s.trim().chars().take(13024).collect::<String>().into();
        }
        true
    }
}
impl Goal{
    pub(crate) fn objective(&self,token:&str)->V{
        let state=&self.objective;
        if state.text.is_empty(){return V::Null}
        static HOME:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
            r#"(?i)(?:[a-z]:[/\\]users[/\\]|/(?:users|home)/)[^/\\:*?"<>|\s]+"#).unwrap());
        let mut s=crate::redaction::clean(&state.text,token);
        if let Ok(home)=std::env::var("USERPROFILE").or_else(|_|std::env::var("HOME")){
            if home.len()>3{s=s.replace(&home,"~").replace(&home.replace('\\',"/"),"~")}
        }
        let text=HOME.replace_all(&s,"~");
        json!({"status":state.status,"objective":text.chars().take(12000).collect::<String>()})
    }
}
