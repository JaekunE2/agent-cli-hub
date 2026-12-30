use super::*;
pub fn valid(name:&str)->bool{
    if name.is_empty() || name.chars().any(char::is_control) || name.ends_with(['.',' ']) ||
        name.contains([':', '/', '\\', '<', '>', '"', '|', '?', '*']){return false}
    let s=name.split('.').next().unwrap_or("").trim_end().to_ascii_lowercase();
    if matches!(s.as_str(),"prn"|"aux"|"con"|"nul"|"conin$"|"conout$"){return false}
    !s.strip_prefix("com").or_else(||s.strip_prefix("lpt")).is_some_and(|n|
        n.chars().count()==1 && "123456789¹²³".contains(n))
}

pub fn additional(doc:&V,values:&V)->Result<Vec<String>>{
    let dirs=values.as_array().filter(|v|v.len()<=8).ok_or(FOLDER)?;
    let mut names=vec![];
    let norm=|p:&str|if cfg!(windows){p.to_lowercase()}else{p.to_owned()};
    let mut seen=std::collections::HashSet::from([norm(text(&doc["cwd"]))]);
    for value in dirs{
        if text(value).encode_utf16().count()>1024{return Err(FOLDER)}
        let path=folder(value)?;
        if seen.insert(norm(&path)){names.push(path)}
    }
    Ok(names)
}

#[test]
fn portable_folder_names(){
    for n in ["COM¹.txt","Lpt3","aux","con.",".","..","bad ","x:y","name*","name?"]{
        assert!(!valid(n),"{n}")
    }
    for n in ["comparison","COMX.md","COM10","한글 폴더"]{assert!(valid(n),"{n}")}
}
