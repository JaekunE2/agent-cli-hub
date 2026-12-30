use super::*;
mod scalars;
pub(super) fn parse(bytes:&[u8],token:&str)->Result<(Value,String),String>{
    let body=std::str::from_utf8(bytes).map_err(|_|BAD)?.trim_start_matches('\u{feff}').replace("\r\n","\n");
    if body.contains('\0'){return Err(BAD.into())}
    let mut meta=json!({});
    if body.lines().next().is_none_or(|v|v.trim_end()!="---"){
        return Ok((meta,clean(&body,token)))
    }
    // Accept only plain scalar fields and lists. Never resolve YAML tags or aliases.
    let mut current="";
    let mut count=0;
    let mut keys=std::collections::HashSet::new();
    let mut nodes=1;
    let mut sequence=false;
    for line in body.split_inclusive('\n').skip(1){
        let close=line.trim_end()=="---";
        if !close&&count+line.len()>16384{return Err(BAD.into())}
        count+=line.len();
        if close{
            let start=body.find('\n').ok_or(BAD)?+1+count;
            return Ok((meta,clean(&body[start..],token)))
        }
        let l=line.trim();
        if l.is_empty()||l.starts_with('#'){continue}
        let (raw,inline)=if let Some(v)=l.strip_prefix("- "){
            if !sequence{return Err(BAD.into())}
            (v.trim(),false)
        }else{
            if line.starts_with(char::is_whitespace){return Err(BAD.into())}
            let (k,v)=l.split_once(':').ok_or(BAD)?;
            current=k.trim().trim_matches(['\'','"']);
            nodes+=2;
            if current.is_empty()||current=="<<"||current.starts_with(['!','*','&'])||!keys.insert(current){return Err(BAD.into())}
            sequence=(v.trim().is_empty()||v.trim_start().starts_with('#'))&&current!="title";
            let v=if sequence{""}else{v.trim()};
            (v,current!="title")
        };
        let values=scalars::parse(raw,inline)?;
        nodes+=values.len();
        if nodes>256||current=="title"&&values.is_empty(){return Err(BAD.into())}
        if matches!(current,"title"|"aliases"|"source"|"sources"|"tags"|"confidence"){
            if meta[current].is_null(){meta[current]=json!([])}
            for s in values{
                let s=s.trim();
                if !s.is_empty(){meta[current].as_array_mut().ok_or(BAD)?.push(json!(clean(s,token)))}
            }
        }
    }
    Err(BAD.into())
}
