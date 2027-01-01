use super::*;

impl Search<'_>{
    pub(super) fn group(&mut self)->Vec<V>{
        let dir=self.scope.dir.as_deref();
        let uses=dir.map(usage::load).unwrap_or_default();
        self.rows.sort_by_cached_key(|r|{
            let src=&r["source"];
            let weight=usage::weight(&uses,text(&src["id"]),text(&r["kind"]));
            std::cmp::Reverse((weight,src["at"].as_i64(),src["type"]=="note"))
        });
        let mut grouped:Vec<V>=vec![];
        let mut seen=HashMap::<String,usize>::new();
        let mut budget=omh::DRAWER_MAX_CHARS;
        for mut row in std::mem::take(&mut self.rows){
            let mut src=row["source"].take();
            let kind=text(&row["kind"]);
            let topic=text(&row["topic"]);
            let key=if topic.is_empty(){format!("text:{}",text(&row["key"]))}else{format!("decision:{topic}")};
            if src["type"]=="note"&&Instant::now()<self.end&&grouped.len()<30{
                let note=json!({"id":src["id"],"session":src["session"],"preview":row["text"]});
                src["changed"]=json!(recall::stale(self.scope.s,&note));
            }
            if let Some(map)=src.as_object_mut(){map.remove("path");map.remove("binding");}
            src["kind"]=json!(kind);
            if let Some(&i)=seen.get(&key){
                let item=&mut grouped[i];
                if !topic.is_empty()&&src["at"].as_i64()>item["sources"][0]["at"].as_i64(){
                    item["kind"]=json!(kind);
                    budget+=text(&item["text"]).chars().count();
                    let body=cut(text(&row["text"]),budget.min(500));
                    budget-=body.chars().count();
                    item["text"]=json!(body);
                    item["confidence"]=row["confidence"].clone();
                }
                if let Some(sources)=item["sources"].as_array_mut(){
                    sources.push(src);
                    sources.sort_by_key(|r|std::cmp::Reverse(r["at"].as_i64()));
                    sources.truncate(8);
                }
                continue
            }
            if grouped.len()>=30||budget<40{self.partial=true;continue}
            let body=cut(text(&row["text"]),budget.min(500));
            budget-=body.chars().count();
            seen.insert(key,grouped.len());
            grouped.push(json!({"text":body,"kind":kind,"confidence":row["confidence"],"sources":[src]}))
        }
        grouped
    }
}
