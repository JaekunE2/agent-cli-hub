use super::*;
mod group;

impl Search<'_>{
    pub(super) fn finish(mut self,b:&V)->Output{
        let s=self.scope.s;
        if Store::load(b)?.root!=s.root{return Err(MISSING.into())}
        let current=Scope::new(s,b)?;
        let mut visible=HashMap::new();
        self.rows.retain(|r|{
            let sid=text(&r["source"]["session"]);
            sid.is_empty()||*visible.entry(sid.to_owned()).or_insert_with(||current.permits(sid))
        });
        let exact=self.rows.iter().any(|r|r["exact"]==true);
        if exact{self.rows.retain(|r|r["exact"]==true)}
        if let Some(key)=b.get("sourceKey"){
            let stale=Ok(json!({"unavailable":true}));
            let Some(row)=self.rows.iter().find(|r|r["source"]["key"]==*key)else{return stale};
            let src=&row["source"];
            let sid=text(&src["session"]);
            if !sid.is_empty()&&!current.current(sid){return stale}
            if src["type"]=="note"{
                if let Some(dir)=&self.scope.dir{usage::record(dir,text(&src["id"]))}
            }
            return Ok(json!({"text":row["text"],"source":src}))
        }
        let items=self.group();
        let agent=text(&b["agent"]);
        let skills=if self.full(){vec![]}else{recall::skills::relevant(s,self.q,agent,None,self.token)};
        let pack=omh::build_recall_pack(&items.iter().map(|r|(
            text(&r["kind"]).into(),text(&r["text"]).into())).collect::<Vec<_>>(),1800);
        let summary=pack["items"].as_array().into_iter().flatten().map(|r|text(&r["body"])).collect::<Vec<_>>();
        let tiers=omh::TieredMemory::new(&summary.iter().take(3).map(|v|cut(v,150)).collect::<Vec<_>>().join("\n"),&summary.join("\n"));
        Ok(json!({"items":items,"skills":skills,"shared":self.shared,"partial":self.partial,
            "attempts":if exact{1}else{2},"ms":self.start.elapsed().as_millis(),
            "shouldFlush":pack["shouldFlush"],"tokens":pack["usedTokens"],"budget":pack["tokenBudget"],"trimmed":pack["droppedCount"],
            "tiers":tiers.to_json()}))
    }
}
