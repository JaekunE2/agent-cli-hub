use super::*;
pub(super) fn fill(row:&mut V,out:&str,failed:bool){
    static NAME:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r"^(?:(not ok|ok) \d+\s+-\s+(.+)|([✖✔])\s+(.+?)\s+\(\d+(?:\.\d+)?ms\)|FAILED\s+(\S+::\S+)(?:\s+-\s+.*)?)$").unwrap());
    static VALUE:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r"^(expected|actual):\s*(true|false|null|-?\d+(?:\.\d+)?)$").unwrap());
    let mut names=Vec::<String>::new();
    let mut current=None;
    let mut values=json!({});
    for line in out.lines().map(str::trim){
        if let Some(c)=NAME.captures(line){
            current=None;
            let bad=c.get(5).is_some()||c.get(1).is_some_and(|m|m.as_str()=="not ok")||
                c.get(3).is_some_and(|m|m.as_str()=="✖");
            if names.len()==3||bad!=failed{continue}
            let Some(m)=c.get(2).or_else(||c.get(4)).or_else(||c.get(5))else{continue};
            let name=m.as_str().trim();
            if !valid(name)||name.len()>240||name.to_lowercase().contains(" # skip")||
                name.to_lowercase().contains(" # todo")||crate::redaction::clean(name,"")!=name{continue}
            if failed&&c.get(1).is_some(){current=Some(name)}
            names.push(name.to_owned());
        }else if line=="..."{current=None}
        else if let Some(key)=current{
            if let Some(v)=VALUE.captures(line).filter(|v|v[2].len()<=32){
                values[key][&v[1]]=json!(&v[2]);
            }
        }
    }
    if names.is_empty(){return}
    row[if failed{"failureNames"}else{"passedNames"}]=json!(names);
    values.as_object_mut().unwrap().retain(|_,v|v["expected"].is_string()&&v["actual"].is_string()&&v["actual"]!=v["expected"]);
    if values.as_object().is_some_and(|m|!m.is_empty()){row["assertions"]=values}
}
