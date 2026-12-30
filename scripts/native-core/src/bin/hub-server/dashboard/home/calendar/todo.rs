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
fn extract_who(s:&str)->Vec<String>{
    let mut out=vec![];
    let mut rest=s;
    while let Some(i)=rest.find("@who("){
        let after=&rest[i..];
        let Some(end)=after.find(')')else{break};
        out.push(after[..=end].to_owned());
        rest=&after[end+1..];
    }
    out
}
fn extract_due(s:&str)->Option<String>{
    let i=s.find("@due(")?;
    let after=&s[i+5..];
    let end=after.find(')')?;
    Some(after[..end].to_owned())
}
fn extract_tags(s:&str)->Vec<String>{
    let tail=s.find("**")
        .and_then(|a|s[a+2..].find("**").map(|b|&s[a+2+b+2..]))
        .unwrap_or(s);
    tail.split_whitespace()
        .filter_map(|t|t.strip_prefix('#'))
        .filter(|t|!t.is_empty()&&!t.contains(['@','#']))
        .map(str::to_owned).collect()
}
fn valid_tags(items:&[V])->Result<String>{
    let mut tags=String::new();
    for tag in items{
        let v=text(tag);
        if v.is_empty()||v.len()>160||v.chars().any(char::is_whitespace)||v.contains(['@','#']){return Err(BAD)}
        tags.push_str(" #");tags.push_str(v);
    }
    Ok(tags)
}
fn apply_change(raw:&str,b:&V,add:bool)->Result<(String,V)>{
    let sep=if raw.contains("\r\n"){"\r\n"}else{"\n"};
    let mut lines=raw.split(sep).map(String::from).collect::<Vec<_>>();
    let reply=if add{
        let title=text(&b["title"]).trim().replace("**","");
        let d=text(&b["date"]);
        if title.is_empty()||title.len()>2000||title.chars().any(char::is_control)||title.contains("@due(")||!date(d){return Err(BAD)}
        let tags=valid_tags(rows(&b["tags"]))?;
        let content=format!("**{title}**{tags} @due({d})");
        if lines.iter().any(|l|matches(l,&key(&content))){return Err(CONFLICT)}
        let first=lines.iter().position(|l|l.starts_with("## 📋")).map_or(lines.len(),|i|i+1);
        let mut end=(first..lines.len()).find(|i|lines[*i].starts_with("## ")).unwrap_or(lines.len());
        while end>first&&lines[end-1].trim().is_empty(){end-=1}
        lines.insert(end,format!("- [ ] {content}"));
        json!({"ok":true})
    }else if b["action"].as_str()==Some("delete"){
        let id=text(&b["id"]);
        let mut found=lines.iter().enumerate().filter(|(_,l)|matches(l,id));
        let (idx,_)=found.next().ok_or(CONFLICT)?;
        if found.next().is_some(){return Err(CONFLICT)}
        lines.remove(idx);
        json!({"ok":true,"deleted":true})
    }else if b["action"].as_str()==Some("edit"){
        let title=text(&b["title"]).trim().replace("**","");
        if title.is_empty()||title.chars().count()>4000||title.chars().any(char::is_control)||title.contains("@due("){return Err(BAD)}
        let id=text(&b["id"]);
        let mut found=lines.iter().enumerate().filter(|(_,l)|matches(l,id));
        let (idx,_)=found.next().ok_or(CONFLICT)?;
        if found.next().is_some(){return Err(CONFLICT)}
        let line=lines[idx].clone();
        let open=line.find('[').ok_or(IO)?;
        let prefix=&line[..open];
        let old_done=line.get(open+1..open+2).ok_or(IO)?!=" ";
        let rest=line.get(open+4..).ok_or(IO)?;
        let (head,note_suffix)=match rest.split_once(" — "){
            Some((h,n))=>(h,format!(" — {n}")),
            None=>(rest,String::new())
        };
        let who=extract_who(head);
        let due=match b.get("date"){
            Some(v) if !text(v).trim().is_empty()=>{
                let d=text(v).trim();
                if !date(d){return Err(BAD)}
                Some(d.to_owned())
            }
            _=>extract_due(head)
        };
        let tags=match b.get("tags"){
            Some(V::Array(arr))=>valid_tags(arr)?,
            Some(V::Null)|None=>{
                let mut t=String::new();
                for v in extract_tags(head){t.push_str(" #");t.push_str(&v);}
                t
            }
            _=>return Err(BAD)
        };
        let done=match b.get("done"){
            Some(V::Null)|None=>old_done,
            Some(v)=>v.as_bool().ok_or(BAD)?
        };
        let mut content=format!("**{title}**{tags}");
        for w in who{content.push(' ');content.push_str(&w);}
        if let Some(d)=due{content.push_str(&format!(" @due({d})"));}
        content.push_str(&note_suffix);
        let new_id=key(&content);
        if lines.iter().enumerate().any(|(i,other)|i!=idx&&matches(other,&new_id)){return Err(CONFLICT)}
        lines[idx]=format!("{prefix}[{}] {content}",if done{"x"}else{" "});
        json!({"ok":true,"id":new_id})
    }else{
        let done=b["done"].as_bool().ok_or(BAD)?;
        let mut found=lines.iter_mut().filter(|l|matches(l,text(&b["id"])));
        let l=found.next().ok_or(CONFLICT)?;
        if found.next().is_some(){return Err(CONFLICT)}
        let i=l.find('[').ok_or(IO)?+1;
        l.replace_range(i..i+1,if done{"x"}else{" "});
        json!({"ok":true})
    };
    let new=lines.join(sep);
    if new.len()>MAX{return Err(BAD)}
    Ok((new,reply))
}
pub(super) fn change(b:&V,add:bool)->Result<V>{
    let (path,old)=open()?;
    let raw=std::str::from_utf8(old.as_deref().unwrap_or(b"## \xf0\x9f\x93\x8b\n")).map_err(|_|IO)?;
    let (new,reply)=apply_change(raw,b,add)?;
    if let Some(bytes)=old{files::edit(&path,new.as_bytes(),&bytes).map_err(|_|CONFLICT)?}
    else{
        files::ensure(path.parent().ok_or(IO)?).map_err(|_|IO)?;
        files::create(&path,new.as_bytes()).map_err(|_|CONFLICT)?
    }
    Ok(reply)
}

#[cfg(test)]
mod tests{
    use super::*;

    #[test]
    fn toggle_edit_and_delete_tasks(){
        let initial="## 📋\n- [ ] **Ship fix** #hub @who(alice) @due(2026-12-30) — check logs\n";
        let id=parse(initial)[0]["id"].as_str().unwrap().to_owned();

        // Toggle
        let (toggled,res)=apply_change(initial,&json!({"id":id,"done":true}),false).unwrap();
        assert_eq!(res,json!({"ok":true}));
        assert!(toggled.starts_with("## 📋\n- [x] **Ship fix**"));

        // Edit preserving @who, note, and done state
        let (edited,res)=apply_change(&toggled,&json!({
            "action":"edit",
            "id":id,
            "title":"Ship hotfix",
            "date":"2026-12-31",
            "tags":["ops","urgent"]
        }),false).unwrap();
        assert_eq!(res["ok"],true);
        let new_id=res["id"].as_str().unwrap().to_owned();
        assert_ne!(new_id,id);
        assert!(edited.contains("- [x] **Ship hotfix** #ops #urgent @who(alice) @due(2026-12-31) — check logs"));

        // Edit validation rejects empty title and invalid date
        assert!(apply_change(&edited,&json!({"action":"edit","id":new_id,"title":"   "}),false).is_err());
        assert!(apply_change(&edited,&json!({"action":"edit","id":new_id,"title":"Ok","date":"2026-13-40"}),false).is_err());
        assert!(apply_change(&edited,&json!({"action":"edit","id":new_id,"title":"a".repeat(4001)}),false).is_err());

        // Delete
        let (deleted,res)=apply_change(&edited,&json!({"action":"delete","id":new_id}),false).unwrap();
        assert_eq!(res,json!({"ok":true,"deleted":true}));
        assert!(!deleted.contains("Ship hotfix"));
    }
}
