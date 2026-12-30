use super::*;
impl Links{
    pub fn parse<'s>(&self,raw:&'s str)->(&'s str,&'s str,&str){
        let h=HEADER.captures(raw);
        let get=|i:usize|h.as_ref().and_then(|v|v.get(i)).map(|m|m.as_str());
        let body=&raw[get(0).unwrap_or("").len()..];
        let sid=get(2).or_else(||source(body.split(" · ").nth(1)?)).unwrap_or("");
        (body,sid,self.group(sid,get(1).unwrap_or("")).0)
    }
}
pub(crate) fn refs(body:&str)->Vec<String>{
    static REF:LazyLock<Regex>=LazyLock::new(||Regex::new(r"\[\[([^\]|#\n]+)(?:[|#][^\]\n]*)?\]\]").unwrap());
    REF.captures_iter(body).take(60).map(|m|{
        let name=m[1].rsplit('/').next().unwrap_or("");
        let name=if name.to_ascii_lowercase().ends_with(".md"){&name[..name.len()-3]}else{name};
        format!("{name}.md")
    }).collect()
}
