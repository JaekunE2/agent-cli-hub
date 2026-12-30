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
            mark_active_bullet(screen,&mut rows);
            while rows.len()>1&&rows.last().is_some_and(|l|l.trim().is_empty()){rows.pop();}
            data["inputLines"]=json!(&rows[rows.len().saturating_sub(n)..]);
        }
    }
}

fn is_bullet_line(line:&str)->bool{
    let t=line.trim_start();
    let mut chars=t.chars();
    matches!(chars.next(),Some('•'|'◦'|'○'))
        &&matches!(chars.next(),Some(' '|'\t'|'\u{a0}'))
        &&chars.as_str().trim().chars().next().is_some()
}

fn has_cursor_marker(line:&str)->bool{
    matches!(line.trim_start().chars().next(),Some('›'|'❯'|'>'|'▶'|'●'|'◉'))
}

fn mark_active_bullet(screen:&vt100::Screen,rows:&mut [String]){
    let (cursor_row,_)=screen.cursor_position();
    let cols=screen.size().1.get();
    let mut bullets:Vec<(usize,bool,bool,Option<vt100::Color>)>=Vec::new();
    for (r,row) in rows.iter().enumerate(){
        if !is_bullet_line(row)||has_cursor_marker(row){continue}
        let mut styled=false;
        let on_cursor=r as u16==cursor_row;
        let mut fg=None;
        for c in 0..cols{
            let Some(cell)=screen.cell(r as u16,c)else{continue};
            if cell.contents().trim().is_empty(){continue}
            if cell.inverse()||cell.bgcolor()!=vt100::Color::Default{styled=true;}
            if fg.is_none(){
                let color=cell.fgcolor();
                if color!=vt100::Color::Default{fg=Some(color);}
            }
        }
        bullets.push((r,styled,on_cursor,fg));
    }
    if bullets.is_empty(){return}
    let has_styled=bullets.iter().any(|(_,s,_,_)|*s);
    let distinct_fg=!has_styled&&bullets.len()>=2&&{
        let first=bullets[0].3;
        bullets.iter().any(|(_,_,_,fg)|*fg!=first)
    };
    let target=if has_styled{
        bullets.iter().find(|(_,s,_,_)|*s).map(|(r,_,_,_)|*r)
    }else if distinct_fg{
        bullets.iter().find(|(_,_,_,fg)|fg.is_some()).map(|(r,_,_,_)|*r)
    }else if bullets.len()>=2{
        let cursor_hits:Vec<_>=bullets.iter().filter(|(_,_,c,_)|*c).collect();
        if cursor_hits.len()==1&&cursor_hits[0].0!=bullets.last().unwrap().0{Some(cursor_hits[0].0)}else{None}
    }else{
        None
    };
    if let Some(r)=target{
        let row=&mut rows[r];
        let trimmed=row.trim_start();
        let indent_len=row.len()-trimmed.len();
        *row=format!("{}› {trimmed}",&row[..indent_len]);
    }
}

#[cfg(test)]
mod tests{
    use super::*;
    use std::num::NonZeroU16;
    fn screen_of(text:&str)->vt100::Parser{
        let mut p=vt100::Parser::new(NonZeroU16::new(8).unwrap(),NonZeroU16::new(60).unwrap(),0);
        p.process(text.as_bytes());
        p
    }
    #[test]
    fn marks_inverse_bullet(){
        let p=screen_of("? 선택\r\n• 첫째\r\n\x1b[7m• 둘째\x1b[0m\r\n• 셋째");
        let mut rows:Vec<_>=p.screen().rows(0,60).collect();
        mark_active_bullet(p.screen(),&mut rows);
        assert!(rows[1].starts_with("• 첫째"));
        assert!(rows[2].starts_with("› • 둘째"));
        assert!(rows[3].starts_with("• 셋째"));
    }
    #[test]
    fn marks_colored_bullet_only_when_distinct(){
        let p=screen_of("? 선택\r\n\x1b[36m• 첫째\x1b[0m\r\n• 둘째\r\n• 셋째");
        let mut rows:Vec<_>=p.screen().rows(0,60).collect();
        mark_active_bullet(p.screen(),&mut rows);
        assert!(rows[1].starts_with("› • 첫째"));
        assert!(rows[2].starts_with("• 둘째"));
        let uniform=screen_of("? 선택\r\n\x1b[36m• 하나\x1b[0m\r\n\x1b[36m• 둘\x1b[0m");
        let mut urows:Vec<_>=uniform.screen().rows(0,60).collect();
        mark_active_bullet(uniform.screen(),&mut urows);
        assert!(urows[1].starts_with("• 하나"));
        assert!(urows[2].starts_with("• 둘"));
    }
}
