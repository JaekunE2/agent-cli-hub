use super::*;
use crate::snippets;
use serde::{Deserialize,Serialize};
mod book;
mod recipe;
mod entry;
mod api;
use book::Book;
use entry::Entry;
use recipe::Recipe;
pub(super) use api::settings;
const STALE:&str="스킬 정보가 변경되었습니다. 새로고침하세요.";

// Only the live, matched completion path enters here. Rebuild and search never learn.
pub(super) fn completed(s:&Store,src:&turns::Source,turn:&turns::Turn,at:i64,token:&str){
    if !Book::exists(s){return}
    let Some(recipe)=Recipe::session(&turn.request,&turn.answer)else{return};
    collect(s,&src.id,src.agent,recipe,at,token)
}

pub(crate) fn learn_preview(cwd:&Path,sid:&str,agent:&str,steps:Vec<String>){
    let (cwd,sid,agent,at)=(cwd.to_owned(),sid.to_owned(),agent.to_owned(),crate::usage::millis());
    let Ok(handle)=tokio::runtime::Handle::try_current()else{return};
    handle.spawn_blocking(move||{
        let Ok(s)=Store::load(&json!({"cwd":cwd}))else{return};
        if Book::exists(&s){
            collect(&s,&sid,&agent,Recipe::browser(steps),at,"")
        }
    });
}

fn collect(s:&Store,sid:&str,agent:&str,recipe:Recipe,at:i64,token:&str){
    let _guard=GATE.blocking_lock();
    let run=||->Result<(),String>{
        let latest=Store::load(&json!({"cwd":s.cwd}))?;
        if latest.root!=s.root||!auto::enabled(s,"")||!auto::enabled(s,sid){return Ok(())}
        let mut book=Book::load(s)?;
        if !book.accepting(at){return Ok(())}
        let Some(item)=Entry::new(s,sid,agent,recipe)else{return Ok(())};
        if book.add(item)?{
            book.save()?;
            if book.mode=="auto"{
                let binding=book.binding.clone();
                book.install(0,s,token,&binding)?;
                book.save()?;
            }
        }
        Ok(())
    };
    if run().is_err(){eprintln!("프로젝트 스킬 학습을 저장하지 못했습니다. 스킬 설정을 확인하세요.")}
}

pub(super) fn generated(id:&str)->bool{
    id.starts_with("hub-learn-")&&id.rsplit('-').next().is_some_and(|s|s.len()==16&&s.bytes().all(|b|b.is_ascii_hexdigit()))
}
pub(super) fn relevant(s:&Store,task:&str,agent:&str,profile:Option<&Path>)->Option<String>{
    if !Book::exists(s)||!auto::enabled(s,""){return None}
    let book=Book::load(s).ok()?;
    if !book.accepting(crate::usage::millis()){return None}
    let topic=recipe::topic(task)?;
    book.items.iter().filter(|r|r.agent==agent&&r.recipe.topic==topic&&r.status=="active")
        .find(|r|r.ready(&book.project,profile)&&r.profile(s).is_some()).map(|r|r.id.clone())
}
