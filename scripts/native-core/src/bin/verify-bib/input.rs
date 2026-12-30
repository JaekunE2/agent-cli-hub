use super::*;
use std::collections::{BTreeMap,HashSet};
#[derive(serde::Deserialize)]
pub struct Entry {
    pub entry_key:String,
    fields:BTreeMap<String,String>,
}
impl Entry {
    pub fn field(&self,name:&str)->&str{
        self.fields.get(name).map_or("",String::as_str)
    }
    pub fn arxiv(&self)->&str{
        use std::sync::LazyLock;
        static ID:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(r"[0-9]{4}\.[0-9]{4,5}").unwrap());
        let id=self.field("eprint");
        if !id.is_empty(){return id}
        ["journal","url"].iter().find_map(|k|ID.find(self.field(k))).map_or("",|m|m.as_str())
    }
}
fn safe(key:&str)->bool{
    if key.is_empty()||key.chars().any(|c|c.is_control()||r#"\/:*?"<>|"#.contains(c)){return false}
    let base=key.split('.').next().unwrap().trim_end().to_uppercase();
    !matches!(base.as_str(),"CON"|"PRN"|"AUX"|"NUL"|"CONIN$"|"CONOUT$")
        && !["COM","LPT"].iter().any(|p|base.strip_prefix(p).is_some_and(|n|
            n.chars().count()==1&&"0123456789¹²³".contains(n)))
}
pub fn parse(src:&str,abstracts:bool)->Result<Vec<Entry>,Error>{
    let mut keys=HashSet::new();
    let mut entries=Vec::new();
    let de=serde_bibtex::de::Deserializer::from_str(src.trim_start_matches('\u{feff}'));
    for row in de.into_iter_regular_entry::<Entry>(){
        let mut e=row?;
        if abstracts&&!safe(&e.entry_key){return Err("unsafe abstract filename".into())}
        if !keys.insert(e.entry_key.to_lowercase()){return Err("duplicate citation key".into())}
        e.fields=e.fields.into_iter().map(|(k,v)|(k.to_lowercase(),clean(&v.replace(['{','}'],"")))).collect();
        entries.push(e);
    }
    if entries.is_empty(){return Err("no BibTeX entries".into())}
    Ok(entries)
}
pub fn clean(s:&str)->String{s.split_whitespace().collect::<Vec<_>>().join(" ")}
pub fn similarity(a:&str,b:&str)->f64{
    fn words(s:&str)->HashSet<String>{
        s.split(|c:char|!c.is_alphanumeric()).filter(|w|w.len()>2).map(str::to_lowercase).collect()
    }
    let (a,b)=(words(a),words(b));
    a.intersection(&b).count() as f64/a.len().max(b.len()).max(1) as f64
}
