use super::*;
#[path="table/quoting.rs"]
mod quoting;
fn read(s:&str)->Result<Matrix>{
    quoting::validate(s)?;
    let mut csv=csv::ReaderBuilder::new().has_headers(false).from_reader(s.as_bytes());
    let mut table=vec![];
    let mut cells=0;
    for record in csv.records(){
        let row=record.map_err(|_|BAD)?;
        cells+=row.len();
        if cells>1_000_000{return Err(LARGE)}
        if row.len()==1&&row.get(0)==Some(""){continue}
        table.push(row.iter().map(String::from).collect())
    }
    if table.is_empty(){return Err(BAD)}
    Ok(table)
}
pub(super) fn encode(table:Matrix)->Result<Vec<u8>>{
    let mut csv=csv::WriterBuilder::new().terminator(csv::Terminator::CRLF)
        .from_writer(vec![0xef,0xbb,0xbf]);
    for mut row in table{
        for field in &mut row{
            if field.starts_with(['=','+','-','@','\t','\r']){field.insert(0,'\'')}
        }
        csv.write_record(row).map_err(|_|BAD)?;
    }
    let mut bytes=csv.into_inner().map_err(|_|BAD)?;
    bytes.truncate(bytes.len().saturating_sub(2));
    Ok(bytes)
}
pub(super) fn convert(id:&str,files:Vec<&str>)->Result<Vec<u8>>{
    let mut table=read(files[0])?;
    if id=="csv-merge"{
        for f in files.into_iter().skip(1){
            let next=read(f)?;
            if table[0]!=next[0]{return Err(BAD)}
            table.extend(next.into_iter().skip(1))
        }
        return encode(table)
    }
    let n=table[0].len();
    if id=="csv-md"{
        table.insert(1,vec!["---".into();n]);
        return Ok(table.into_iter().map(|row|{
            let cells=row.iter().map(|v|v.replace('|',"\\|").replace("\r\n","\n").replace('\n',"<br>")).collect::<Vec<_>>();
            format!("| {} |",cells.join(" | "))
        }).collect::<Vec<_>>().join("\n").into_bytes())
    }
    let names=table.remove(0);
    if names.iter().any(|v|v.trim().is_empty())||names.iter().collect::<HashSet<_>>().len()!=n{return Err(BAD)}
    if serde_json::to_vec(&names).map_err(|_|BAD)?.len().saturating_mul(table.len())>16_000_000{return Err(LARGE)}
    let records:Vec<_>=table.into_iter().map(|row|V::Object(names.iter().cloned()
        .zip(row.into_iter().map(V::String)).collect())).collect();
    serde_json::to_vec_pretty(&records).map_err(|_|BAD)
}
