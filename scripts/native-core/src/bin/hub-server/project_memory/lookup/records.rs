use super::*;
impl Search<'_>{
    pub(super) fn notes(&mut self)->Result<(),String>{
        let Some(dir)=&self.scope.dir else{return Ok(())};
        let mut ids=fs::read_dir(dir).map_err(|_|BAD)?.filter_map(|e|e.ok()?.file_name().into_string().ok())
            .filter(|id|notes::ID.is_match(id)).collect::<Vec<_>>();
        ids.sort_unstable_by(|a,b|b.cmp(a));
        self.partial|=ids.len()>512;
        for id in ids.into_iter().take(512){
            if self.full(){break}
            let Ok(Some(bytes))=files::read(&dir.join(&id),65536)else{continue};
            let Ok(raw)=std::str::from_utf8(&bytes)else{continue};
            let (body,sid,g)=self.scope.links.parse(raw);
            if !self.scope.includes(sid,g){continue}
            let (title,value)=body.split_once('\n').unwrap_or(("",body));
            let generated=title.contains(" · History ")||title.contains(" · Auto ");
            if generated&&sid.is_empty()||!sid.is_empty()&&!self.scope.current(sid){continue}
            let value=value.trim();
            let (q,a)=value.split_once("\n작업 응답 · ").unwrap_or((value,""));
            let role=if generated{"user"}else{"note"};
            self.add(q.trim_start_matches("사용자 요청 · "),a,role,
                json!({"type":"note","id":id,"session":sid,"at":usage::at(&id),"revision":hash(raw)}));
        }
        Ok(())
    }

    pub(super) fn history(&mut self){
        let s=self.scope;
        let end=self.end.min(Instant::now()+Duration::from_millis(360));
        if self.full(){return}
        let mut sessions=Vec::new();
        let partial=crate::structured::search::project::visit(&s.rules,&s.archived,self.token,end,
            |id,cwd|s.matches(cwd)&&s.permits(id),|id|sessions.push(id.into()),|sid,agent,i,ts,user,value|{
                self.add(value,"",if user{"user"}else{"assistant"},
                    json!({"type":"chat","session":sid,"at":ts,"index":i,"agent":agent}));
            });
        self.sessions=sessions;
        self.partial|=partial.unwrap_or(true);
    }
}
