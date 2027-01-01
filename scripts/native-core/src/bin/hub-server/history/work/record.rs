use super::*;
mod generation;
pub(crate) use generation::identify;
impl Turn{
    pub(super) fn add(&mut self,path:&str,span:Span,stats:Option<Stats>){
        if !valid(path)||path.encode_utf16().take(513).count()>512{return}
        if let Some(entry)=self.files.iter_mut().find(|e|e.path==path){
            if entry.refs.iter().any(|r|r.at==span.at&&r.id==span.id||
                !r.id.is_empty()&&r.id==span.id&&!span.local_id){return}
            if entry.refs.len()>=4{entry.refs.remove(0);entry.partial=true}
            entry.refs.push(span);
            entry.stats=entry.stats.zip(stats).map(|((a,b),(c,d))|(a+c,b+d));
        }else if self.files.len()<20{
            self.files.push(Entry{path:path.into(),stats,refs:vec![span],partial:false});
        }else{self.more_files=true}
    }
    pub(super) fn finish(self,id:u64,generated:Option<V>)->Record{
        let files=self.files.iter().map(|e|{
            let mut v=json!({"path":e.path,"hasDiff":e.refs.iter().any(|s|s.diff)});
            if let Some((a,b))=e.stats{v["added"]=json!(a);v["removed"]=json!(b)}
            v
        }).collect::<Vec<_>>();
        let mut summary=json!({"id":id.to_string(),"files":files,"checks":self.checks,"moreFiles":self.more_files});
        if self.more_checks{summary["moreChecks"]=json!(true)}
        if !self.plan.is_null(){summary["plan"]=self.plan}
        let origin=(self.started>0&&crate::schedule::input::uuid(&self.id)).then_some((self.id,self.started));
        Record{id,summary,files:self.files,generated,origin}
    }
}
impl Log{
    pub(in crate::history) fn decorate(&self,offset:u64,row:&mut V){
        if let Some(r)=self.results.get(&offset){row["workResult"]=r.summary.clone()}
    }
    pub(in crate::history) fn generated(&self,offset:u64)->Option<V>{
        self.results.get(&offset)?.generated.clone()
    }
}

