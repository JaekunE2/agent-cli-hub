use super::*;
// Rebuild from the reviewed hunk while preserving the worktree's actual line endings.
pub(super) fn worktree(old:&[u8],patch:&str)->Result<Vec<u8>>{
    let src=std::str::from_utf8(old).map_err(|_|INVALID)?;
    if src.contains('\0'){return Err(INVALID)}
    let eol=if src.contains("\r\n"){"\r\n"}else{"\n"};
    let mut rows=patch.split_terminator('\n');
    let span=rows.find(|l|l.starts_with("@@ ")).and_then(|h|h.split_whitespace().nth(2))
        .and_then(|s|s.strip_prefix('+')).ok_or(INVALID)?;
    let (num,count)=span.split_once(',').unwrap_or((span,"1"));
    let line=num.parse::<usize>().map_err(|_|INVALID)?;
    let first=if count=="0"{line}else{line.checked_sub(1).ok_or(INVALID)?};
    let mut lines=src.split_inclusive('\n');
    let mut out=String::new();
    for _ in 0..first{out.push_str(lines.next().ok_or(CHANGED)?)}
    for row in rows{
        let body=row.get(1..).ok_or(INVALID)?;
        let content=body.strip_suffix('\r').unwrap_or(body);
        if row.starts_with('-'){
            out.push_str(content);
            out.push_str(eol);
            continue
        }
        let raw=lines.next().ok_or(CHANGED)?;
        if raw.strip_suffix("\r\n").or_else(||raw.strip_suffix('\n'))!=Some(content){return Err(CHANGED)}
        if row.starts_with(' '){out.push_str(raw)}
    }
    for rest in lines{out.push_str(rest)}
    if out==src{return Err(CHANGED)}
    Ok(out.into_bytes())
}
