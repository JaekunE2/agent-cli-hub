use crate::{gateway::Host,read,state::Term};
use serde_json::{Value as V,json};
mod detect;
pub(crate) mod stall;
pub(crate) mod startup;
pub(crate) mod timeline;
pub(crate) mod interrupt;
pub(crate) mod agy;
pub(crate) mod codex;
mod refresh;
mod quick;
pub(crate) use refresh::refresh;
#[derive(Default)]
pub struct Prompt{
    pub(crate) stopped:interrupt::Interrupt,
    pub(crate) input_seq:u64,
    monitor:timeline::Monitor,
    codex:codex::Signal,agy:agy::Signal,resized:u64,block:&'static str,
    signal:&'static str,dirty:bool,revision:u64,kind:&'static str,session:V,quick:Option<quick::Ticket>,stamp:Vec<u8>,used:bool
}
impl Prompt{
    pub fn resize(&mut self){self.resized=crate::state::now();self.dirty=true}
    pub fn output(&mut self,data:&str,agy:bool){
        self.dirty|=agy||!self.kind.is_empty()||data.contains(['›','❯','>','▶','●','◉','•','○','?','？'])||
            ["Working","interrupted","Worked for","enter","Enter","Esc","esc","엔터","선택","Sign in","Login","press R","model","Model","effort","Effort","gpt-","GPT-","mode","opus","sonnet","·","│"].iter().any(|w|data.contains(w))||stall::dirty(data);
    }
    pub fn pending(&self)->bool{self.dirty||!self.kind.is_empty()}
    pub fn input(&mut self){
        self.input_seq=self.input_seq.wrapping_add(1);
        self.stopped.clear();
        self.signal="";
        self.used=true;
        self.quick=None;
    }
}
fn eligible(t:&Term)->bool{
    t.process.is_some()&&t.exited.is_none()&&t.hibernate.is_none()&&t.meta["hibernation"].is_null()
        &&t.meta["operator"]!=true&&t.meta["remoteRun"].is_null()
        &&matches!(t.meta["agent"].as_str(),Some("codex"|"claude"|"agy"))
}
fn current(t:&Term)->bool{
    eligible(t)&&t.prompt.revision==t.revision&&t.prompt.session==t.meta["sessionId"]&&!t.prompt.dirty
}
fn ticket(t:&Term)->Option<&quick::Ticket>{
    if !t.meta["projectTask"].is_null()&&t.meta["projectTask"]!=false
        &&!t.meta["projectTask"]["runId"].is_string(){return None}
    if !current(t)||t.prompt.used||t.meta["startupHandling"]==true||
        !matches!(t.meta["startupBlock"].as_str(),None|Some(""|"confirmation"|"permission")){return None}
    t.prompt.quick.as_ref()
}
pub fn accepts(t:&Term,b:&V)->bool{
    ticket(t).is_some_and(|v|v.accepts(&b["expectedApprovalId"]))&&b["expectedSessionId"]==t.meta["sessionId"]&&
        b["keys"].as_array().is_some_and(|a|a.len()==1&&matches!(a[0].as_str(),Some("enter"|"esc")))&&
        b.as_object().is_some_and(|o|o.keys().all(|k|matches!(k.as_str(),"id"|"expectedSessionId"|"expectedStartedAt"|
            "expectedApprovalId"|"keys"|"_suffix"|"_freshSuffix"|"_queueId")))
}
pub(crate) fn awaiting_input(t:&Term)->bool{current(t)&&!t.prompt.kind.is_empty()}
pub fn decorate(t:&Term,row:&mut V){
    if !eligible(t){return}
    agy::decorate(t,row);
    codex::decorate(t,row);
    t.prompt.monitor.decorate(row);
    if t.prompt.dirty{row["appReady"]=json!(false)}
    if !awaiting_input(t){return}
    row["responseKind"]=json!(t.prompt.kind);
    if !t.prompt.block.is_empty(){row["startupBlock"]=json!(t.prompt.block)}
    row["needsInput"]=json!(true);
    row["appReady"]=json!(false);
    if let Some(v)=ticket(t){v.decorate(row)}
}
pub fn waiting(lines:&[String])->bool{!startup::assess(lines).0.is_empty()}
