use super::*;
pub(super) fn matches_prompt(screen:&vt100::Screen,kind:&str,exit:bool)->bool{
    let mut rows:Vec<_>=screen.rows(0,screen.size().1.get()).collect();
    if matches!(kind,"claude"|"codex"|"agy"){crate::composer::strip(screen,&mut rows)}
    let row=usize::from(screen.cursor_position().0);
    let Some(line)=rows.get(row)else{return false};
    let line=line.trim();
    if matches!(kind,"cmd"|"powershell"|"pwsh"){
        let Some(prefix)=line.strip_suffix('>')else{return false};
        let path=prefix.strip_prefix("PS ").unwrap_or(prefix);
        return std::path::Path::new(path).is_absolute()&&!path.contains('>')
    }
    if crate::approval::waiting(&rows){return false}
    if kind=="agy"&&crate::approval::agy::signal(&rows)==crate::approval::agy::Signal::Busy{return false}
    if exit{
        let Some(input)=line.strip_prefix(['›','❯','>'])else{return false};
        if kind!="codex"||input.trim()!="/exit"{return false}
    }else if !matches!(line,"›"|"❯"|">"){return false}
    if rows.iter().rev().take(14).any(|l|{
        let l=l.to_lowercase();
        ["esc to interrupt","esc to cancel","ctrl+c to interrupt","esc to stop","tab to steer",
            "reverse-i-search:","press enter to confirm"].iter().any(|k|l.contains(k))
    }){return false}
    // A wrapped draft on a following line must not be mistaken for an empty prompt.
    rows[row+1..].iter().find(|s|!s.trim().is_empty()).is_none_or(|s|
        s.trim().starts_with(['─','━','╰','└']))
}
pub(super) fn ready(h:&Host,id:&str,b:&V)->Result<(),&'static str>{
    let row=&b["expected"];
    let kind=row["agent"].as_str().or(row["kind"].as_str()).unwrap_or_default();
    let e="화면이 바뀌었거나 입력 초안이 있습니다.";
    let ok=crate::read::with_screen(h,id,0,|t|{
        if snapshot(h,t)!=*row||t.process.is_none(){return Err(e)}
        Ok(())
    },|c,_,u|c.parser.as_ref().is_some_and(|p|p.screen().size()==(u.rows,u.cols)&&matches_prompt(p.screen(),kind,false)))?;
    if !ok{return Err(e)}
    children::alone(row,matches!(b["op"].as_str(),Some("hibernate"|"check")))
}
