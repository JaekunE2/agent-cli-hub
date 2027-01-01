use super::*;
mod command;
pub(in crate::history) use command::caption;
use std::sync::{LazyLock,Arc};

#[derive(Default,Clone)]
pub(super) struct State{at:i64,version:i64,text:Arc<str>,status:String,pub(super) percent:Option<u64>}
impl State{
    pub(super) fn update(&mut self,at:i64,status:&str,body:Option<&str>)->bool{
        if at<self.at||!matches!(status,"active"|"paused"|"blocked"|"failed"|"complete"|"cleared"){return false}
        self.at=at;
        let previous=self.text.clone();
        if body.is_some()||status=="cleared"{self.percent=None}
        if status=="cleared"{self.text=Arc::default()}
        else if let Some(s)=body{
            // Extra space keeps a Hub token crossing the display limit intact for redaction.
            self.text=s.trim().chars().take(13024).collect::<String>().into();
        }
        // Local acknowledgements follow the objective through progress, pause and resume.
        // A replacement or a new run after completion must never inherit the old mark.
        if previous!=self.text||self.status=="complete"&&status!="complete"{
            self.version=at.max(self.version.saturating_add(1));
        }
        self.status=status.into();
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
        json!({"status":state.status,"goalVersion":state.version,"percent":state.percent,
            "objective":text.chars().take(12000).collect::<String>()})
    }
}

#[cfg(test)]
#[test]
fn goal_version_tracks_new_objectives_even_at_the_same_timestamp(){
    let mut s=State::default();
    assert!(s.update(1,"active",Some("A")));
    let first=s.version;
    assert!(s.update(2,"paused",None));
    assert!(s.update(3,"active",Some("A")));
    assert!(!s.update(2,"cleared",None));
    assert_eq!(s.version,first);
    assert!(s.update(3,"active",Some("B")));
    assert!(s.version>first);
    let second=s.version;
    assert!(s.update(3,"complete",None));
    assert!(s.update(3,"active",Some("B")));
    assert!(s.version>second);
    let third=s.version;
    assert!(s.update(3,"cleared",None));
    assert!(s.update(3,"active",Some("B")));
    assert!(s.version>third);
}
