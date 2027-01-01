use super::*;
impl Search<'_>{
    pub(in crate::project_memory::lookup) fn with_transcripts(mut self,b:&V)->Output{
        if !enabled()||self.full(){return self.finish(b)}
        let scope=self.scope;
        let Some(id)=project(scope,b)else{return self.finish(b)};
        // A concurrent permissions refresh must not hide a result. Stay within
        // the search deadline and bound the wait for unrelated memory writes.
        let wait=self.end.saturating_duration_since(Instant::now()).min(Duration::from_millis(200));
        let lock=tokio::runtime::Handle::current().block_on(async{
            tokio::time::timeout(wait,GATE.lock()).await
        });
        let Ok(_guard)=lock else{self.partial=true;return self.finish(b)};
        let mut db=Ledger::load(scope.s,id.clone())?;
        let end=self.end;
        let partial=db.visit(scope,|row,body|{
            self.lines(row,&id,&body,text(&b["sourceKey"]));
        },end)?;
        self.partial|=partial;
        if project(scope,b).as_ref()!=Some(&id){self.rows.retain(|r|r["source"]["type"]!="transcript")}
        self.finish(b)
    }
    fn lines(&mut self,row:&V,id:&str,body:&str,key:&str){
        static TIME:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
            r"(?:^|\s|\[)((?:\d{1,2}:)?[0-5]?\d:[0-5]\d(?:[.,]\d{1,3})?)(?:\s|\]|$)").unwrap());
        for (i,line) in body.lines().enumerate(){
            if self.full(){break}
            if line.len()>16384{self.partial=true;continue}
            if query::matches(&line.to_lowercase(),&self.words,&self.retry).is_none(){continue}
            let time=TIME.captures(line).map(|c|c[1].to_owned());
            let count=self.rows.len();
            self.add(line,"","transcript",json!({"type":"transcript","id":row["id"],"project":id,
                "date":row["date"],"session":row["session"],"time":time,"line":i+1}));
            if key.is_empty()||self.rows.len()==count||self.rows[count]["source"]["key"]!=key{continue}
            let context=body.lines().enumerate().take(i+3).skip(i.saturating_sub(2))
                .filter_map(|(j,s)|{
                    if s.len()>16384{return None}
                    let clean=turns::summary(s,self.token);
                    (!clean.is_empty()).then(||json!({"line":j+1,"text":clean}))
                }).collect();
            self.rows[count]["source"]["binding"]=V::Array(context);
        }
    }
}
