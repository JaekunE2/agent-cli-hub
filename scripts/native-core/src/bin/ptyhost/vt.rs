use crate::state::Term;
use std::num::NonZeroU16;
pub struct Update{
    pub rows:NonZeroU16,pub cols:NonZeroU16,
    pub data:String,pub end:u64,pub reset:bool,
    pub exit:Option<u32>,pub at:u64,
}
impl Term{
    pub fn update(&self,offset:u64)->Option<Update>{
        if self.cols>1000||self.rows>1000{return None}
        let diff=self.buf.end.checked_sub(offset)?;
        Some(Update{
            rows:self.rows.try_into().ok()?,cols:self.cols.try_into().ok()?,
            data:self.buf.last(diff.min(1_000_000) as usize),
            end:self.buf.end,reset:diff>1_000_000,exit:self.exited,
            at:self.write.max(self.meta["lastInputAt"].as_u64().unwrap_or(self.started)),
        })
    }
    pub fn agent(&self)->&str{
        self.meta["agent"].as_str().or_else(||self.meta["cmd"].as_str()
            .and_then(|s|s.rsplit(['/', '\\']).next())).unwrap_or("").trim_end_matches(".exe")
    }
}
pub fn parse(parser:&mut Option<vt100::Parser>,u:&Update,history:usize)->Vec<String>{
    if u.reset{*parser=None}
    let vt=parser.get_or_insert_with(||vt100::Parser::new(u.rows,u.cols,1000));
    if vt.screen().size()!=(u.rows,u.cols){vt.set_size(u.rows,u.cols)}
    if !u.data.is_empty(){vt.process(u.data.as_bytes())}
    let screen=vt.screen_mut();
    let count=history.min(screen.scrollback_len());
    let mut lines=Vec::new();
    let mut offset=count;
    let width=u.cols.get();
    while offset>0{
        screen.set_scrollback(offset);
        lines.extend(screen.rows(0,width).take(offset));
        offset=offset.saturating_sub(u.rows.get() as usize);
    }
    screen.set_scrollback(0);
    lines.extend(screen.rows(0,width));
    while lines.len()>1&&lines.last().is_some_and(|l|l.trim().is_empty()){lines.pop();}
    lines
}
