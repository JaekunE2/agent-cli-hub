use super::*;
impl Turn{
    pub(super) fn claude(&mut self,e:&V,line:Line,assistant:bool)->bool{
        let msg=&e["message"];
        if line.raw.len()<=MAX{
            for b in rows(&msg["content"]){
                match text(&b["type"]){
                    "tool_use"=>{
                        let (id,args)=(text(&b["id"]),&b["input"]);
                        match text(&b["name"]){
                            "Write"|"Edit"|"MultiEdit"=>{
                                let path=text(&args["file_path"]);
                                if valid(path){self.remember(id,Action::File(path.into()))}
                            }
                            "Bash"=>if let Some(c)=checks::parse(&args["command"],&e["timestamp"],&V::Null){
                                self.remember(id,Action::Check(c))
                            },
                            _=>()
                        }
                    }
                    "tool_result"=>{
                        let (id,r)=(text(&b["tool_use_id"]),&e["toolUseResult"]);
                        match self.take(id){
                            Some(Action::File(path)) if b["is_error"]!=true=>{
                                let stats=patch::read(e,"claude",&path,id,1).as_deref().map(patch::stats);
                                self.add(&path,line.span(id,stats.is_some()),stats);
                            }
                            Some(Action::Check(c)) if r["interrupted"]!=true&&r["backgroundTaskId"].is_null()&&r["task_id"].is_null()=>{
                                let out=if text(&r["stdout"]).is_empty(){&b["content"]}else{&r["stdout"]};
                                self.check(c,b["is_error"]==true,out,&e["timestamp"]);
                            }
                            _=>()
                        }
                    }
                    _=>()
                }
            }
        }
        if assistant&&msg["stop_reason"]=="end_turn"&&e["isApiErrorMessage"]!=true&&e["error"].is_null()&&e["apiErrorStatus"].is_null(){
            self.answer=Some(line.at);
            return true
        }
        false
    }
}
