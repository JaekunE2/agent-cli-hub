use super::*;
mod draft;
mod startup;
use crate::approval::agy;
#[derive(Default)]
pub(super) struct Screen{
    model_prompt:bool,
    end:u64,at:u64,blank:bool,agy:agy::Signal,navigation:Option<String>,pub frame:Option<echo::Frame>,pub blocked:bool,pub busy:bool,pub prompt:bool,pub draft:bool,pub search:bool,pub steer:bool
}
pub(super) fn read(host:&Host,id:&str,b:&V)->Screen{
    read::with_screen(host,id,0,|t|Ok(t.meta["agent"].clone()),|cache,agent,u|{
        let lines=&cache.lines[cache.lines.len().saturating_sub(u.rows.get() as usize)..];
        let mut rows=lines.iter().rev().take(14).map(|s|s.trim().to_lowercase());
        let mut s=Screen{end:u.end,at:u.at,blocked:crate::approval::waiting(lines),..Default::default()};
        if b["nativeChat"]==true&&s.blocked{s.navigation=crate::approval::startup::keys(lines)}
        s.draft=cache.parser.as_ref().is_some_and(|p|draft::present(p.screen()));
        if agent=="codex"&&b["nativeSlash"]==true&&b["submit"]==true&&b["expectedSessionId"].is_string()&&
            prompt::body(b).starts_with("/model ")&&!s.draft{
            s.model_prompt=cache.parser.as_ref().is_some_and(|p|model_prompt(p.screen()));
        }
        s.frame=echo::scan(lines,b,agent.as_str().unwrap_or(""));
        if agent=="codex"{s.busy=crate::approval::codex::signal(lines)==crate::approval::codex::Signal::Busy}
        if agent=="agy"{
            s.agy=agy::signal(lines);
            s.blank=cache.parser.as_ref().is_some_and(|p|{
                let screen=p.screen();
                let row=screen.cursor_position().0;
                screen.rows(0,screen.size().1.get()).nth(row as usize).is_some_and(|s|s.trim()==">")
            });
        }
        let mut past_composer=false;
        for line in &mut rows{
            if line.starts_with("reverse-i-search:"){s.search=true}
            if line.contains("tab to steer")||line.contains("tab to queue"){s.steer=true}
            let old_footer=past_composer&&line.contains("enter to confirm");
            if !old_footer&&["esc to interrupt","esc to cancel","ctrl+c to interrupt","esc to stop"].iter().any(|v|line.contains(v)){
                s.busy=true
            }
            if !past_composer&&["do you trust","trust this folder","approve this","would you like to run","yes, proceed",
                "press enter to confirm","enter to select","allow once","accept edits?","sign in to",
                "permission required","선택하세요","승인하시겠"].iter().any(|v|line.contains(v)){
                s.blocked=true
            }
            if matches!(line.as_str(),"›"|"❯"){past_composer=true}
            if line=="❯"||line=="›"||line==">"||line.starts_with("› ")||line.starts_with("❯ "){s.prompt=true}
        }
        s
    }).unwrap_or_else(|_|Screen{blocked:true,..Default::default()})
}
fn model_prompt(screen:&vt100::Screen)->bool{
    let (row,col)=screen.cursor_position();
    col==2&&screen.rows(0,screen.size().1.get()).nth(row as usize)
        .is_some_and(|s|s.trim_end()=="›"||s.starts_with("› "))
}
#[test]
fn codex_model_requires_cursor_in_empty_composer(){
    for (raw,ok) in [("› Ask Codex to do anything\x1b[1;3H",true),("› draft",false),
        ("› \r\n  ",false),("❯ ",false)]{
        let mut p=vt100::Parser::default();
        p.process(raw.as_bytes());
        assert_eq!(model_prompt(p.screen())&&!draft::present(p.screen()),ok);
    }
}
impl Screen{
    pub(super) fn empty_agy(&self)->bool{self.blank&&self.agy==agy::Signal::Ready}
    pub(super) fn verify(&mut self,t:&Term){
        if t.buf.end!=self.end||t.write.max(t.meta["lastInputAt"].as_u64().unwrap_or(t.started))!=self.at{self.blocked=true}
        self.blocked|=t.meta["needsInput"]==true||t.meta["startupBlock"].as_str().is_some_and(|v|!v.is_empty());
        self.busy|=agy::busy(t,self.agy)||t.meta["status"]=="busy"||t.meta["turnActive"]==true;
    }
    pub(super) fn idle(&self,t:&Term)->bool{
        if self.blocked||self.busy||self.search||self.draft{return false}
        let last=t.write.max(t.meta["lastInputAt"].as_u64().unwrap_or_default());
        let ended=t.meta["turnEndedAt"].as_u64().unwrap_or_default();
        if ended>last||last==0&&t.meta["status"]=="idle"{return true}
        // Codex continues animating its terminal title even while idle.
        self.prompt&&t.output_at>last&&(self.model_prompt&&t.meta["status"]=="idle"||now().saturating_sub(t.output_at)>=350)&&
            (last==0||now().saturating_sub(last)>=1000)
    }
}
