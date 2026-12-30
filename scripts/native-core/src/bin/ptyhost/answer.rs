pub fn fragment(lines:&[String],agent:&str)->String{
    let mark=if agent=="codex"{'•'}else{'●'};
    let Some((pos,first))=lines.iter().enumerate().rev().find_map(|(i,s)|{
        let rest=s.strip_prefix(mark)?;
        rest.starts_with(char::is_whitespace).then_some((i,rest.trim_start()))
    }) else{return String::new()};
    let lower=first.to_ascii_lowercase();
    let word=lower.split(|c:char|!c.is_ascii_alphanumeric()&&c!='_').next().unwrap_or("");
    if ["working","ran","running","explored","edited","added","deleted","called",
        "searching","reading","thinking","reasoning","compacting","waiting"].contains(&word)
        ||lower.strip_prefix("updated plan").is_some_and(|s|
            !s.starts_with(|c:char|c.is_ascii_alphanumeric()||c=='_'))
        ||first.split_once('(').is_some_and(|(s,_)|!s.is_empty()&&
            s.chars().all(|c|c.is_ascii_alphanumeric()||"_.-".contains(c))){
        return String::new()
    }
    let mut text=first.to_owned();
    for (i,line) in lines.iter().enumerate().skip(pos+1){
        let s=line.trim_end();
        if s.starts_with(['›','❯']){
            if lines[i+1..].iter().any(|v|v.starts_with(['•','◦','●','›','❯'])){return String::new()}
            break
        }
        let body=s.trim_start().to_ascii_lowercase();
        if body.starts_with(['└','⎿','▸']){return String::new()}
        if !s.is_empty()&&!s.starts_with(char::is_whitespace)
            ||["───","━━━","esc to ","tab to "].iter().any(|v|body.starts_with(v))
            ||body.starts_with(['•','◦'])&&body.contains("interrupt"){break}
        text.push('\n');
        text.extend(s.chars().skip(2));
    }
    let low=text.to_ascii_lowercase();
    if ["[[","hub smart","esc to interrupt","hub_progress","│","┌","┐","┘"]
        .iter().any(|s|low.contains(s)){return String::new()}
    let text=text.trim_end();
    let mut left=14000;
    let mut start=text.len();
    for (i,c) in text.char_indices().rev(){
        if left<c.len_utf16(){break}
        left-=c.len_utf16();
        start=i;
    }
    text[start..].to_owned()
}
