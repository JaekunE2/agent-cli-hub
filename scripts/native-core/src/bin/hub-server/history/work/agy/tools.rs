use super::*;
pub(super) fn start(s:&str)->Option<u64>{
    static START:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r"(?m)^Made \d+ replacements? in .* starting at line (\d+) ").unwrap());
    if s.lines().any(|l|l.starts_with("Created file.")){return Some(1)}
    START.captures(s)?.get(1)?.as_str().parse().ok()
}
impl Turn{
    pub(super) fn planner(&mut self,e:&V,line:Line,step:u64){
        for (i,tool) in rows(&e["tool_calls"]).iter().take(64).enumerate(){
            let args=&tool["args"];
            let Some(n)=step.checked_add(i as u64+1)else{return};
            let key=n.to_string();
            match text(&tool["name"]){
                "edit_file"|"write_file"=>{
                    let path=text(&args["Path"]);
                    if !valid(path){continue}
                    let id=i.to_string();
                    let stats=patch::read(e,"agy",path,&id,1).as_deref().map(patch::stats);
                    self.remember(&key,Action::Agy(path.into(),Span{local_id:true,..line.span(&id,stats.is_some())},stats));
                }
                "finish"=>{
                    self.finish=text(&args["reason"]).chars().take(4000).collect();
                    self.remember(&key,Action::Finish);
                }
                "run_command"=>if let Some(c)=checks::parse(&args["CommandLine"],&e["created_at"],&args["Cwd"]){
                    self.remember(&key,Action::Check(c));
                }
                _=>()
            }
        }
    }
}
