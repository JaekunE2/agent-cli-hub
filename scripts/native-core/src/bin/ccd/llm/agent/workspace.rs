use super::*;
mod paths;
mod matcher;
mod details;
mod draft;
pub(super) use draft::propose;
pub(super) use details::{batch,info};
mod walk;
pub(super) use walk::run as search;
const BAD:&str="읽기 전용 작업 폴더 범위와 파일을 확인하세요.";

pub(super) fn roots(a:&Args,cfg:&V)->Result<Vec<PathBuf>>{
    let config=a.or("root",text(&cfg["agentRoot"]));
    if config.is_empty()&&!a.has("root"){
        let default=env::var_os("USERPROFILE").or_else(||env::var_os("HOME"))
            .map(PathBuf::from).ok_or(BAD)?.join("llm-workspace");
        if !default.try_exists().map_err(|_|BAD)?{return Ok(vec![])}
        store::directory(&default)?;
        return Ok(vec![default])
    }
    let mut roots=vec![];
    for name in config.split(',').map(str::trim){
        if name.is_empty()||roots.len()>=8{return Err(BAD.into())}
        let path=std::path::absolute(name).map_err(|_|BAD)?;
        store::directory(&path)?;
        if path.parent().is_none(){return Err(BAD.into())}
        roots.push(path);
    }
    Ok(roots)
}

pub(super) fn entries(root:&Path,rel:&str)->Result<V>{
    let dir=paths::resolve(root,rel)?;
    store::directory(&dir)?;
    let mut entries=vec![];
    for row in fs::read_dir(dir).map_err(|_|BAD)?.take(1000).flatten(){
        if entries.len()>=100{break}
        let Ok(name)=row.file_name().into_string()else{continue};
        if !paths::allowed(&name){continue}
        let Ok(m)=row.file_type()else{continue};
        if (m.is_file()&&store::safe_file(&row.path()))||
            (m.is_dir()&&store::directory(&row.path()).is_ok()){entries.push(json!({"name":name,"directory":m.is_dir()}))}
    }
    Ok(V::Array(entries))
}

pub(super) fn excerpt(root:&Path,rel:&str,args:&V)->Result<V>{
    let f=paths::resolve(root,rel)?;
    let data=store::read(&f,1024*1024)?.ok_or(BAD)?;
    if data.contains(&0){return Err(BAD.into())}
    let source=std::str::from_utf8(&data).map_err(|_|BAD)?;
    let tail=args["tail"].as_u64();
    let start=if let Some(n)=tail{
        (source.lines().count() as u64).saturating_sub(n)+1
    }else{args["start_line"].as_u64().unwrap_or(1)};
    let max=args["max_lines"].as_u64().or_else(||args["head"].as_u64()).or(tail).unwrap_or(80);
    if !(1..=200).contains(&max)||!(1..=1048576).contains(&start){return Err(BAD.into())}
    let mut remaining=source.lines().skip(start as usize-1);
    let part=remaining.by_ref().take(max as usize).collect::<Vec<_>>().join("\n");
    Ok(json!({"text":part.chars().take(12000).collect::<String>(),"start_line":start,"truncated":remaining.next().is_some()||part.chars().nth(12000).is_some()}))
}
