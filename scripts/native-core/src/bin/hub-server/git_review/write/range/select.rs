use super::*;
pub(super) fn patch(diff:&str,q:&V,reverse:bool)->Result<String>{
    let index=|key:&str|q[key].as_u64().and_then(|n|usize::try_from(n).ok()).ok_or(INVALID);
    let (a,b)=(index("start")?,index("end")?);
    let lines:Vec<_>=diff.split_terminator('\n').collect();
    if a>b||b>=lines.len()||diff.contains(['\0','\u{fffd}'])||!diff.starts_with("diff --git ")||
        lines.iter().skip(1).any(|l|["diff ","new ","old ","deleted ","rename ","copy ","\\ "].iter().any(|p|l.starts_with(p))){
        return Err(INVALID)
    }
    let first=lines.iter().position(|l|l.starts_with("@@ ")).ok_or(INVALID)?;
    let h=lines[..=a].iter().rposition(|l|l.starts_with("@@ ")).ok_or(INVALID)?;
    if a<=h||!lines[..first].iter().any(|l|l.starts_with("--- a/")||l.starts_with("--- \"a/")){
        return Err(INVALID)
    }
    let mut body=lines[..first].to_vec();
    body.push(lines[h]);
    let mut selected=false;
    let mut patch=body.join("\n")+"\n";
    for (i,line) in lines.iter().enumerate().skip(h+1){
        if line.starts_with("@@ "){if i<=b{return Err(INVALID)}break}
        let sign=*line.as_bytes().first().ok_or(INVALID)?;
        if !matches!(sign,b' '|b'+'|b'-'){return Err(INVALID)}
        if sign==b' '||i>=a&&i<=b{
            selected|=sign!=b' ';
            patch.push_str(line);
        }else if sign==if reverse{b'+'}else{b'-'}{
            patch.push(' ');
            patch.push_str(&line[1..]);
        }else{continue}
        patch.push('\n')
    }
    if !selected{return Err(INVALID)}
    Ok(patch)
}
