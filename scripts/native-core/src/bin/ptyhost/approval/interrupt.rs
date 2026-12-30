use super::*;
use std::sync::atomic::{AtomicU64,Ordering};
const CONFIRMED:u64=1<<63;
#[derive(Default)]
pub(crate) struct Interrupt{
    key:AtomicU64,
    children:u64
}
impl Interrupt{
    pub fn clear(&mut self){*self.key.get_mut()=0}
    pub fn accepted(&mut self,data:&str,busy:bool){
        if data.contains('\u{3}'){self.children=crate::state::now()}
        if busy{*self.key.get_mut()=crate::state::now()}
    }
    pub fn observe(&self,row:&mut V,now:u64){
        if self.children!=0{row["subagentsInterruptedAt"]=self.children.into()}
        let mark=self.key.load(Ordering::Relaxed);
        if mark!=0{
            let at=mark&!CONFIRMED;
            let stale=if mark==at{now.saturating_sub(at)>15_000}else{row["status"]=="busy"};
            if stale||blocked(row){
                self.key.store(0,Ordering::Relaxed)
            }else if row["status"]=="idle"&&row["turnActive"]!=true{
                self.key.store(at|CONFIRMED,Ordering::Relaxed);
                row["turnStoppedAt"]=at.max(row["lastInputAt"].as_u64().unwrap_or(0)).into()
            }
        }
        if row["turnAborted"]==true&&row["turnEndedAt"].as_u64()>=row["lastInputAt"].as_u64(){
            row["turnStoppedAt"]=row["turnEndedAt"].clone()
        }
    }
}
fn blocked(row:&V)->bool{
    row["needsInput"]==true||row["restoring"]==true||row["startupBlock"].as_str().is_some_and(|s|!s.is_empty())
}
pub(crate) fn busy(t:&Term,data:&str)->bool{
    if !matches!(data,"\x1b"|"\u{3}")||!eligible(t)||t.prompt.pending(){return false}
    let row=t.display();
    row["status"]=="busy"&&!blocked(&row)
}
#[test]
fn terminal_interrupt_requires_idle(){
    let mut event=Interrupt::default();
    let mut row=json!({"status":"busy"});
    event.key.store(100,Ordering::Relaxed);
    event.observe(&mut row,200);
    assert!(row["turnStoppedAt"].is_null());
    row["status"]="idle".into();
    event.observe(&mut row,250);
    event.observe(&mut row,20_000);
    assert_eq!(row["turnStoppedAt"],100);
    event.clear();
    event.key.store(100,Ordering::Relaxed);
    let mut row=json!({"status":"idle","needsInput":true});
    event.observe(&mut row,110);
    assert!(row["turnStoppedAt"].is_null());
    event.key.store(100,Ordering::Relaxed);
    row["needsInput"]=false.into();
    event.observe(&mut row,20_000);
    assert!(row["turnStoppedAt"].is_null());
}
