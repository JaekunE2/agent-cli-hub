use super::*;
mod names;
mod times;
#[derive(Clone)]
pub(super) struct Call{
    pub row:V,
    requested:Option<i64>,
    pub started:Option<i64>
}
fn time(v:&V)->Option<i64>{chrono::DateTime::parse_from_rfc3339(v.as_str()?).ok().map(|d|d.timestamp_millis())}
pub(super) fn parse(input:&V,at:&V,cwd:&V)->Option<Call>{
    static TEST:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r"(?i)^(npm (?:run )?test(?::[\w-]+)?|(?:pnpm|yarn|bun) test|node --test|(?:python(?:3)? -m )?pytest|npx playwright test|cargo test|go test|dotnet test)(?:\s|$)").unwrap());
    let raw=if let Some(a)=input.as_array(){
        let from=a.iter().position(|v|matches!(text(v).to_ascii_lowercase().as_str(),"-command"|"-c"|"/c")).map_or(0,|n|n+1);
        a[from..].iter().map(text).collect::<Vec<_>>().join(" ")
    }else{input.as_str()?.into()};
    let s=raw.trim();
    let s=s.strip_prefix('"').and_then(|x|x.strip_suffix('"')).or_else(||
        s.strip_prefix('\'').and_then(|x|x.strip_suffix('\''))).unwrap_or(s);
    if s.len()>16384||s.contains(['&',';','|','<','>','$','\x60','\r','\n']){return None}
    let label=TEST.captures(s)?.get(1)?.as_str();
    let mut row=json!({"command":label});
    if s!=label||!text(cwd).is_empty(){
        row["checkKey"]=json!(&crate::schedule::storage::digest(&serde_json::to_vec(&(s,text(cwd))).ok()?)[..24]);
    }
    Some(Call{row,requested:time(at),started:None})
}
impl Call{
    pub fn begin(&mut self,at:&V){self.started=time(at)}
}
fn key(c:&V)->&V{if c["checkKey"].is_string(){&c["checkKey"]}else{&c["command"]}}
impl Turn{
    pub(super) fn check(&mut self,mut call:Call,failed:bool,output:&V,end:&V){
        let buf=super::super::parse::content(output);
        let plain=times::strip(&buf);
        times::fill(&mut call,failed,&plain,time(end));
        names::fill(&mut call.row,&plain,failed);
        self.dirty=true;
        self.checks.push(call.row);
        if self.checks.len()<=12{return}
        self.more_checks=true;
        let skip=self.checks.iter().enumerate().position(|(i,c)|c["failed"]!=true||
            self.checks[i+1..].iter().any(|later|key(later)==key(c)));
        self.overflow|=skip.is_none();
        self.checks.remove(skip.unwrap_or(0));
    }
}
