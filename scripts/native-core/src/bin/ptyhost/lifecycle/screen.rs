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
fn welcome(screen:&vt100::Screen,switch:bool)->bool{
    let (row,col)=screen.cursor_position();
    let rows:Vec<_>=screen.rows(0,screen.size().1.get()).collect();
    let Some(line)=rows.get(row as usize)else{return false};
    let hint=switch&&line.starts_with("› ")&&(2..screen.size().1.get()).all(|c|
        screen.cell(row,c).is_none_or(|cell|cell.contents().trim().is_empty()||cell.dim()));
    if col!=2||screen.row_wrapped(row)||!hint&&!matches!(line.trim_end(),"› Ask Codex to do anything"|"› Ask anything"|"›")||
        crate::approval::waiting(&rows){return false}
    let mut footer=false;
    for line in rows.iter().skip(row as usize+1).map(|s|s.trim()).filter(|s|!s.is_empty()){
        if !footer&&line.to_ascii_lowercase().starts_with("gpt-")&&line.contains('·'){footer=true}
        else if !footer||!line.contains("shortcuts"){return false}
    }
    footer&&!rows.iter().any(|s|s.to_lowercase().contains("esc to "))
}
#[test]
fn codex_workspace_prompt_only_during_switch(){
    for (input,allowed) in [("\x1b[2mImprove documentation\x1b[0m",true),("draft",false),
        ("\r\nsecond line",false),("draft\x1b[2m more\x1b[0m",false)]{
        let mut parser=vt100::Parser::default();
        parser.process(format!("› {input}\r\nGPT-6.3-Astra max · D:\\work\x1b[1;3H").as_bytes());
        assert_eq!(welcome(parser.screen(),true),allowed);
        assert!(!welcome(parser.screen(),false));
    }
}
#[test]
fn blank_codex_only(){
    for (line,cursor,ok) in [("› Ask Codex to do anything",3,true),("› draft",3,false),
        ("› Ask Codex to do anything",15,false),("› \r\nmore",3,false)]{
        let mut p=vt100::Parser::default();
        p.process(format!("{line}\r\n\r\n  GPT-6.3-Astra medium · folder\r\n ? for shortcuts\x1b[1;{cursor}H").as_bytes());
        assert_eq!(welcome(p.screen(),false),ok);
    }
    let fresh=json!({"agent":"codex","lastInputAt":0,"queuedChatCount":0,"status":"unknown"});
    assert!(children::fresh_codex(&fresh));
    for (key,value) in [("sessionId",json!("saved")),("lastInputAt",json!(123)),("queuedChatCount",json!(1)),
        ("turnActive",json!(true)),("needsInput",json!(true)),("status",json!("busy")),("agent",json!("agy")),
        ("operator",json!(true)),("hasInitialPrompt",json!(true)),("startupBlock",json!("locked"))]{
        let mut t=fresh.clone();t[key]=value;
        assert!(!children::fresh_codex(&t));
    }
}
pub(super) fn ready(h:&Host,id:&str,b:&V)->Result<(),&'static str>{
    let row=&b["expected"];
    let kind=row["agent"].as_str().or(row["kind"].as_str()).unwrap_or_default();
    let e="화면이 바뀌었거나 입력 초안이 있습니다.";
    let fresh=b["op"]=="close"&&children::fresh_codex(row);
    let switch=kind=="codex"&&policy::switching(b);
    let ok=crate::read::with_screen(h,id,0,|t|{
        if snapshot(h,t)!=*row||t.process.is_none(){return Err(e)}
        Ok(())
    },|c,_,u|c.parser.as_ref().is_some_and(|p|p.screen().size()==(u.rows,u.cols)&&
        (matches_prompt(p.screen(),kind,false)||(fresh||switch)&&welcome(p.screen(),switch))))?;
    if !ok{return Err(e)}
    #[cfg(windows)]
    if fresh&&children::companion::startup(row)==Some(true){return Ok(())}
    children::alone(row,matches!(b["op"].as_str(),Some("hibernate"|"check")))
}
