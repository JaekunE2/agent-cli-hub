use super::*;
pub(in crate::projects::plan::forge) async fn all(s:&Site,path:&str,key:&str)->Fetch<Vec<V>>{
    let mut seen=std::collections::HashSet::new();
    let mut out=Vec::new();
    let separator=if path.contains('?'){'&'}else{'?'};
    for page in 1..=50{
        let uri=format!("{path}{separator}per_page=100&page={page}");
        let (v,more)=call(s,&uri,None).await?;
        let list=v.as_array().ok_or(BAD)?;
        let before=seen.len();
        for row in list{
            let id=number(&row[key]).ok_or(BAD)?;
            if seen.insert(id){out.push(row.clone())}
        }
        if !more.unwrap_or(list.len()>=100){return Ok(out)}
        if seen.len()==before{return Err(BAD)}
    }
    Err(BAD)
}
