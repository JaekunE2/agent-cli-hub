use super::*;
impl Search<'_>{
    pub(super) fn wiki(&mut self)->Result<(),String>{
        if !self.scope.sid.is_empty()||!self.scope.group.is_empty()||self.full(){return Ok(())}
        let Ok(_guard)=library::GATE.try_lock()else{self.partial=true;return Ok(())};
        let Ok(cfg)=library::config::load()else{self.partial=true;return Ok(())};
        if cfg.raw["recall"]!=true{return Ok(())}
        let Ok(pages)=library::scan::recall(&cfg,self.token)else{self.partial=true;return Ok(())};
        self.shared=true;
        for p in pages.as_array().into_iter().flatten(){
            if self.full(){break}
            if p["changedSources"].is_array(){continue}
            let title=text(&p["id"]);
            if turns::summary(title,self.token).is_empty(){continue}
            let body=text(&p["text"]);
            let Some(snippet)=self.excerpt(title,body)else{continue};
            self.add(&snippet,"","wiki",json!({"type":"wiki","id":title,
                "binding":cfg.binding,"at":p["mtime"],"revision":hash(body)}));
        }
        Ok(())
    }
    pub(super) fn meetings(&mut self)->Result<(),String>{
        let Some(data)=history::policy::load("data/project-collab.json")else{self.partial=true;return Ok(())};
        if data["version"]!=1{return Ok(())}
        let Some(projects)=crate::projects::snapshot()else{self.partial=true;return Ok(())};
        for p in projects.iter(){
            if self.full(){break}
            if p["archivedAt"].as_i64().unwrap_or(0)>0||p["deleted"]==true||
                !self.scope.matches(text(&p["cwd"])){continue}
            let id=text(&p["id"]);
            for row in data["projects"][id]["jointReviews"].as_array().into_iter().flatten(){
                if row["projectId"]!=id{continue}
                for line in row["evidence"].as_array().into_iter().flatten(){
                    if self.full(){return Ok(())}
                    if !line["fromSessionId"].is_null()&&!line["fromSessionId"].is_string(){continue}
                    let sid=text(&line["fromSessionId"]);
                    if sid.is_empty()&&!self.scope.includes("","")||!sid.is_empty()&&!self.scope.current(sid){continue}
                    let title=turns::summary(text(&row["title"]),self.token);
                    self.add(text(&line["summary"]),"","meeting",json!({"type":"meeting","session":sid,
                        "project":id,"review":row["id"],"id":line["id"],"title":title,"at":line["at"],
                        "agent":turns::summary(text(&line["fromAgent"]),self.token)}));
                }
            }
        }
        Ok(())
    }
}
