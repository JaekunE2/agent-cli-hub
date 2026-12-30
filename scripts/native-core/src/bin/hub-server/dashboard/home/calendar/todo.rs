use super::*;
use crate::library::files;
use calendar_text::{parse,matches,key};
const MAX:usize=4*1024*1024;
fn open()->Result<(PathBuf,Option<Vec<u8>>)>{
    let path=path("todo","todo.md")?;
    let dir=path.parent().ok_or(IO)?;
    if !files::directory(dir).map_err(|_|IO)?{return Ok((path,None))}
    let bytes=files::read(&path,MAX).map_err(|_|IO)?;
    Ok((path,bytes))
}
pub(super) fn list()->Result<Vec<V>>{
    let (_,old)=open()?;
    let s=std::str::from_utf8(old.as_deref().unwrap_or_default()).map_err(|_|IO)?;
    Ok(parse(s.trim_start_matches('\u{feff}')))
}
pub(super) fn change(b:&V,add:bool)->Result<V>{
    let (path,old)=open()?;
    let raw=std::str::from_utf8(old.as_deref().unwrap_or(b"## \xf0\x9f\x93\x8b\n")).map_err(|_|IO)?;
    let sep=if raw.contains("\r\n"){"\r\n"}else{"\n"};
    let mut lines=raw.split(sep).map(String::from).collect::<Vec<_>>();
    if add{
        let title=text(&b["title"]).trim().replace("**","");
        let d=text(&b["date"]);
        let mut tags=String::new();
        if title.is_empty()||title.len()>2000||title.chars().any(char::is_control)||title.contains("@due(")||!date(d){return Err(BAD)}
        for tag in rows(&b["tags"]){
            let v=text(tag);
            if v.is_empty()||v.len()>160||v.chars().any(char::is_whitespace)||v.contains(['@','#']){return Err(BAD)}
            tags.push_str(" #");tags.push_str(v);
        }
        let content=format!("**{title}**{tags} @due({d})");
        if lines.iter().any(|l|matches(l,&key(&content))){return Err(CONFLICT)}
        let first=lines.iter().position(|l|l.starts_with("## 📋")).map_or(lines.len(),|i|i+1);
        let mut end=(first..lines.len()).find(|i|lines[*i].starts_with("## ")).unwrap_or(lines.len());
        while end>first&&lines[end-1].trim().is_empty(){end-=1}
        lines.insert(end,format!("- [ ] {content}"));
    }else{
        let done=b["done"].as_bool().ok_or(BAD)?;
        let mut found=lines.iter_mut().filter(|l|matches(l,text(&b["id"])));
        let l=found.next().ok_or(CONFLICT)?;
        if found.next().is_some(){return Err(CONFLICT)}
        let i=l.find('[').ok_or(IO)?+1;
        l.replace_range(i..i+1,if done{"x"}else{" "});
    }
    let new=lines.join(sep);
    if new.len()>MAX{return Err(BAD)}
    if let Some(bytes)=old{files::edit(&path,new.as_bytes(),&bytes).map_err(|_|CONFLICT)?}
    else{
        files::ensure(path.parent().ok_or(IO)?).map_err(|_|IO)?;
        files::create(&path,new.as_bytes()).map_err(|_|CONFLICT)?
    }
    Ok(json!({"ok":true}))
}
