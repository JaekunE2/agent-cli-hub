use super::*;
pub fn save(path:&Path,data:&[u8])->Result<(),Error>{
    let mut tmp=tempfile::NamedTempFile::new_in(path.parent().ok_or("invalid output path")?)?;
    tmp.write_all(data)?;
    tmp.persist(path)?;
    Ok(())
}
pub fn emit(mut row:V,dir:Option<&Path>,source:&Path)->Result<V,Error>{
    let abs=row.as_object_mut().unwrap().shift_remove("abstract").unwrap_or_default();
    let summary=abs.as_str().filter(|s|!s.is_empty());
    row["hasAbstract"]=json!(summary.is_some());
    let key=row["key"].as_str().unwrap();
    let via=row["via"].as_str().unwrap();
    let title=row["found"].as_str().unwrap_or("(nothing)");
    if row["ok"]==true{
        if let Some(dir)=dir{
            let file=dir.join(format!("{key}.txt"));
            if file.canonicalize().ok().as_deref()==Some(source){return Err("abstract would overwrite input".into())}
            let text=summary.unwrap_or("(abstract not available — read the paper itself before citing it for a claim)");
            save(&file,format!("{title}\nsource: {via}\n\n{text}\n").as_bytes())?;
        }
        println!("OK   {key:28} {via:16}");
    }else{
        println!("FAIL {key:28} {via:16} → found: {title} {}",row["note"].as_str().unwrap_or(""));
    }
    Ok(row)
}
