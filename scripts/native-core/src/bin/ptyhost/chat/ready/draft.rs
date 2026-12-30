fn hint(value:&str)->bool{
    let v=value.trim_end_matches(['.','…']).to_lowercase();
    if matches!(v.as_str(),"ask codex to do anything"|"ask anything"|"type your message"|"type a message"|"message claude")
        ||v.starts_with("try \"")&&v.ends_with('"'){return true}
    ["plan mode: research & plan only (shift+tab to cycle)",
        "auto mode: edits & safe commands auto-approved (shift+tab to cycle)"].iter()
        .any(|s|*s==v||v.len()>=12&&value.len()>v.len()&&s.starts_with(&v))
}
// Inspect only the live cursor and its wrapped input, never the scrollback.
pub(super) fn present(screen:&vt100::Screen)->bool{
    let (row,col)=screen.cursor_position();
    let width=screen.size().1.get();
    let cursor=usize::from(row);
    let lines:Vec<_>=screen.rows(0,width).take(cursor+1).collect();
    let mut i=cursor;
    while let Some(line)=lines.get(i){
        let trimmed=line.trim_start();
        if let Some(tail)=trimmed.strip_prefix(['›','»','❯','>']).filter(|v|v.is_empty()||v.starts_with(char::is_whitespace)){
            if i<cursor{return !tail.trim().is_empty()||lines[i+1..].iter().any(|l|!l.trim().is_empty())}
            if tail.trim().is_empty(){return false}
            let marker=line.chars().count()-trimmed.chars().count()+2;
            if usize::from(col)>marker{return true}
            if hint(tail.trim()){return false}
            return (marker as u16..width).any(|c|screen.cell(row,c)
                .is_some_and(|v|!v.contents().trim().is_empty()&&!v.dim()))
        }
        if i==0||!screen.row_wrapped((i-1) as u16){break}
        i-=1;
    }
    false
}
#[cfg(test)]mod tests;

