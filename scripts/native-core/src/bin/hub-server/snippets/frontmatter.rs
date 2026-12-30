use super::*;
use std::{path::Path,time::SystemTime,collections::HashMap,sync::LazyLock};
#[derive(Default,Clone)]
pub struct Info{pub name:String,pub description:String,pub hidden:bool}
fn is_block_header(raw:&str)->bool{
    let head=raw.split('#').next().unwrap_or("").trim();
    let mut chars=head.chars();
    if !matches!(chars.next(),Some('>'|'|')){return false}
    let rest:String=chars.collect();
    if rest.is_empty(){return true}
    matches!(rest.as_bytes(),
        [b'+'|b'-']|[b'1'..=b'9']|[b'1'..=b'9',b'+'|b'-']|[b'+'|b'-',b'1'..=b'9'])
}
pub fn parse(src:&str)->Info{
    let mut lines=src.trim_start_matches('\u{feff}').lines();
    if lines.next().map(str::trim)!=Some("---"){return Info::default()}
    let mut out=Info::default();
    let mut multi=false;
    for line in lines {
        let trimmed=line.trim();
        if matches!(trimmed,"---"|"..."){
            out.description=out.description.chars().take(260).collect();
            return out
        }
        if multi && (trimmed.is_empty() || line.starts_with([' ','\t'])){
            if !trimmed.is_empty(){
                if !out.description.is_empty(){out.description.push(' ')}
                out.description.push_str(trimmed)
            }
            continue
        }
        multi=false;
        let Some((key,raw))=line.split_once(':') else{continue};
        let key=key.trim();
        let trimmed_raw=raw.trim();
        let s=trimmed_raw.trim_matches(['\'','"']).trim();
        match key{
            "description" if is_block_header(trimmed_raw)=>{
                out.description.clear();
                multi=true;
            }
            "description"=>{
                out.description=s.to_owned();
                multi=true;
            }
            "name"=>out.name=s.to_owned(),
            _ if key.eq_ignore_ascii_case("user-invocable")=>out.hidden=s.eq_ignore_ascii_case("false"),
            _=>()
        }
    }
    Info::default()
}

type Entries=HashMap<std::path::PathBuf,(SystemTime,u64,Info)>;
static CACHE:LazyLock<Mutex<Entries>>=LazyLock::new(Mutex::default);
pub fn info(path:&Path)->Option<Info>{
    let m=crate::history::files::plain(path)?;
    if !m.is_file() || m.len()>262144{return None}
    let t=m.modified().ok()?;
    {
        let cache=CACHE.lock().ok()?;
        if let Some((stamp,n,info))=cache.get(path){
            if *stamp==t && *n==m.len(){return Some(info.clone())}
        }
    }
    let bytes=crate::library::files::read(path,262144).ok()??;
    let v=parse(std::str::from_utf8(&bytes).ok()?);
    let mut cache=CACHE.lock().ok()?;
    if cache.len()>=1024{cache.clear()}
    cache.insert(path.to_owned(),(t,m.len(),v.clone()));
    Some(v)
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn block_and_ellipsis_delimiters(){
        let info=parse("---   \r\n  name : demo-skill\r\ndescription: >2- # folded\r\n  first line\r\n\r\n  second line\r\nuser-invocable: false\r\n...\r\n# Heading\n");
        assert_eq!(info.name,"demo-skill");
        assert_eq!(info.description,"first line second line");
        assert!(info.hidden);
    }
    #[test]
    fn plain_indented_multiline_and_pipe(){
        let plain=parse("---\nname: alpha\ndescription: starts here\n  continues on next line\n  and third\n---\n");
        assert_eq!(plain.name,"alpha");
        assert_eq!(plain.description,"starts here continues on next line and third");
        let pipe=parse("---\nname: beta\ndescription: |\n  line one\n  line two\n---\n");
        assert_eq!(pipe.description,"line one line two");
    }
    #[test]
    fn unclosed_frontmatter_returns_default(){
        let info=parse("---\nname: orphan\ndescription: no closing delimiter\n");
        assert!(info.name.is_empty());
        assert!(info.description.is_empty());
    }
}
