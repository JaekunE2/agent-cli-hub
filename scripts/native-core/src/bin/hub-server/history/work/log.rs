use super::*;
impl Log{
    pub(in crate::history) fn no_tools(&self)->bool{
        self.current.as_ref().is_some_and(|turn|turn.calls.is_empty())
    }
    pub(in crate::history) fn output(&mut self,line:Line){
        if line.raw.len()>MAX{return}
        if let Some(turn)=self.current.as_mut().filter(|t|!t.calls.is_empty()){
            if let Ok(e)=serde_json::from_slice::<V>(line.raw){turn.command(&e)}
        }
    }
    pub(in crate::history) fn event(&mut self,agent:&str,e:&V,line:Line,msg:&mut Option<V>,goal:&mut crate::history::goal::Goal){
        if e["isSidechain"]==true||e["isMeta"]==true||e["isCompactSummary"]==true{return}
        let p=&e["payload"];
        let role=msg.as_ref().map(|v|text(&v["role"]));
        if agent=="codex"{
            if e["type"]=="turn_context"||p["type"]=="task_started"{
                if let Some(id)=p["turn_id"].as_str().filter(|s|valid(s)){
                    if !self.current.as_ref().is_some_and(|t|t.id==id){
                        let started=e["timestamp"].as_str().and_then(|s|chrono::DateTime::parse_from_rfc3339(s).ok())
                            .map_or(0,|v|v.timestamp_millis());
                        self.current=Some(Turn{started,id:id.into(),..Default::default()});
                    }
                }
                return
            }
        }else if role==Some("user")&&!rows(&e["message"]["content"]).iter().any(|b|b["type"]=="tool_result"){
            self.current=Some(Turn::default());return
        }
        let Some(t)=self.current.as_mut()else{return};
        if agent=="codex"&&p["role"]=="user"&&t.tags.len()<32{
            if let Some(key)=clean::request(&super::super::parse::content(&p["content"])){t.tags.push(key.into())}
        }
        if agent=="codex"&&p["type"]=="turn_aborted"{
            crate::git_review::reply_changes::chat::finish(&self.changes.sid,t.started,&t.tags,false);
        }
        let assistant=role==Some("assistant");
        let done=match agent{
            "codex"=>t.codex(e,line,assistant),
            "claude"=>t.claude(e,line,assistant),
            "agy"=>t.agy(e,line,assistant),
            _=>false,
        };
        if !done{return}
        let Some(t)=self.current.take()else{return};
        if agent=="agy"{goal.agy_finish(&t.finish,&e["created_at"])}
        let git=if agent=="codex"{self.changes.resolve(&t)}else{None};
        if git.is_none()&&t.files.is_empty()&&t.checks.is_empty(){return}
        let mut generated=None;
        let offset=if let Some(a)=t.answer{a}else if agent=="agy"{
            let body=clean::limited("assistant",&t.finish,4000).unwrap_or_else(||"작업이 완료됐습니다.".into());
            *msg=Some(json!({"role":"assistant","text":body,"ts":e["created_at"].as_str()}));
            generated=msg.clone();line.at
        }else{return};
        if self.results.len()>=256{self.results.pop_first();}
        let mut record=t.finish(line.at,generated);
        if let Some(mut files)=git{
            if let Some(list)=files.as_array_mut(){
                record.summary["moreFiles"]=json!(list.len()>20);
                list.truncate(20);
                record.summary["gitSnapshot"]=json!(true);
                record.summary["files"]=files;
            }
        }
        self.results.insert(offset,Arc::new(record));
    }
}
