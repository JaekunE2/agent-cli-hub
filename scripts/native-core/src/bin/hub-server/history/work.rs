use super::{V,json,clean};
use std::{collections::{BTreeMap,VecDeque},sync::{Arc,LazyLock}};
use regex::Regex;
mod patch;
pub(crate) mod record;
mod codex;
mod claude;
mod agy;
mod checks;
mod diff;
mod log;
mod git;
pub(super) mod evidence;
pub(crate) use diff::{local,run};
const MAX:usize=512*1024;
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn valid(s:&str)->bool{!s.is_empty()&&s.len()<=2048&&!s.chars().any(char::is_control)}
#[derive(Clone,Default)]
pub(super) struct Log{
    pub(in crate::history) changes:git::Changes,
    current:Option<Turn>,
    results:BTreeMap<u64,Arc<Record>>,
}
#[derive(Clone,Default)]
struct Turn{
    tags:Vec<String>,started:i64,id:String,answer:Option<u64>,finish:String,final_seen:bool,
    calls:VecDeque<(String,Action)>,files:Vec<Entry>,more_files:bool,checks:Vec<V>,
    dirty:bool,more_checks:bool,overflow:bool,plan:V,
}
#[derive(Clone)]
enum Action{
    Check(checks::Call),File(String),Agy(String,Span,Option<Stats>),Finish,
}
#[derive(Clone)]
struct Entry{path:String,refs:Vec<Span>,partial:bool,stats:Option<Stats>}
#[derive(Clone)]
struct Span{at:u64,id:String,len:usize,hash:String,start:u64,diff:bool,local_id:bool}
type Stats=(u64,u64);
struct Record{id:u64,summary:V,files:Vec<Entry>,generated:Option<V>,origin:Option<(String,i64)>}
#[derive(Copy,Clone)]
pub(super) struct Line<'a>{pub at:u64,pub raw:&'a [u8]}
impl Line<'_>{
    fn span(&self,id:&str,diff:bool)->Span{
        Span{at:self.at,id:id.into(),len:self.raw.len(),hash:crate::schedule::storage::digest(self.raw),start:1,diff,local_id:false}
    }
}
impl Turn{
    fn remember(&mut self,id:&str,action:Action){
        if !valid(id)||id.len()>256||self.calls.iter().any(|(key,_)|key==id){return}
        if matches!(action,Action::Check(_)){self.dirty=true}
        if self.calls.len()==64{self.calls.pop_front();}
        self.calls.push_back((id.into(),action))
    }
    fn take(&mut self,id:&str)->Option<Action>{
        let i=self.calls.iter().position(|(key,_)|id==key)?;
        let a=self.calls.remove(i)?.1;
        if matches!(a,Action::Check(_)){self.dirty=true}
        Some(a)
    }
}
#[cfg(test)]mod tests;
