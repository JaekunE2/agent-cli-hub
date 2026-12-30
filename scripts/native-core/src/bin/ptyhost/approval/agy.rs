use super::*;

#[derive(Default,Clone,Copy,PartialEq,Eq,Debug)]
pub(crate) enum Signal{#[default] Quiet,Ready,Busy}

// The VT100 cache has already stripped control sequences and obsolete screen content.
pub(crate) fn signal(rows:&[String])->Signal{
    let mut prompt=false;
    let mut spinner=false;
    for raw in rows.iter().rev().skip_while(|v|v.trim().is_empty()).take(8){
        let line=raw.trim().to_ascii_lowercase();
        if ["esc to cancel","esc to interrupt","ctrl+c to cancel","ctrl+c to interrupt","ctrl+c to stop"]
            .iter().any(|s|line.contains(s)){return Signal::Busy}
        let glyph=line.starts_with(|c:char|('\u{2801}'..='\u{28ff}').contains(&c));
        if glyph&&(line.contains("running command...")||line.contains("running command…")){return Signal::Busy}
        prompt|=line==">";
        spinner|=glyph||["thinking","working","running","generating"].iter().any(|word|
            line.split_once(word).is_some_and(|(_,tail)|tail.starts_with("...")||tail.starts_with('…')));
    }
    if prompt{Signal::Ready}else if spinner{Signal::Busy}else{Signal::Quiet}
}
fn streaming(out:u64,start:u64,resize:u64,now:u64)->bool{
    out.saturating_sub(start)>3500&&out.saturating_sub(resize)>=2500&&now.saturating_sub(out)<1800
}
pub(crate) fn busy(t:&Term,signal:Signal)->bool{
    if t.meta["agent"]!="agy"{return false}
    let last=t.prompt.resized.max(t.meta["lastResizeAt"].as_u64().unwrap_or_default());
    t.meta["background"]==true||signal==Signal::Busy||signal==Signal::Quiet&&
        streaming(t.output_at,t.started,last,crate::state::now())
}
pub(super) fn decorate(t:&Term,row:&mut V){
    if t.meta["agent"]!="agy"{return}
    let signal=t.prompt.agy;
    if t.meta["turnActive"]==true||busy(t,signal){
        row["status"]=json!("busy");
        row["appReady"]=json!(false);
    }else if row["status"]=="unknown"&&signal==Signal::Ready&&current(t)&&t.output_at>=t.write{
        row["status"]=json!("idle");
    }
}

#[cfg(test)] mod tests;
