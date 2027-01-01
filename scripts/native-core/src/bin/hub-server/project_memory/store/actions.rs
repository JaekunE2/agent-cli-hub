use super::*;
impl Store{
    pub fn run(self,b:&V,local:bool,token:&str)->Output{
        if b.is_null(){
            let (mut bytes,mut notes)=(0u64,0u64);
            if let Some(root)=self.root.as_ref(){
                if files::directory(root)?{usage(root,&mut bytes,&mut notes)?}
            }
            return Ok(json!({"root":self.root,"bytes":bytes,"notes":notes}))
        }
        let action=text(&b["action"]);
        match action{
            "location"=>Ok(json!({"root":self.root,"base":self.base,"custom":self.cfg.get(&self.key).is_some()})),
            "relocate"=>self.relocate(b),
            "prepare"=>{
                let s=text(&b["text"]);
                if s.trim().is_empty()||s.encode_utf16().count()>12000||
                    b["task"].as_str().is_none_or(|t|t.encode_utf16().count()>800){return Err("전달할 내용을 확인하세요.".into())}
                if !files::directory(&self.cwd)?{return Err(INVALID.into())}
                Ok(json!({"cwd":self.cwd,"text":clean(s,token),"task":clean(text(&b["task"]),token)}))
            }
            "auto"=>auto::state(&self,b,local),
            "list" if self.root.is_none()=>Ok(json!({"notes":[],"groups":[]})),
            _ if self.root.is_none()=>Err("저장소를 먼저 연결하세요.".into()),
            "auto-skills" if local=>learning::settings(&self,b,token),
            "daily" if local=>lookup::day(&self,b,token),
            "transcript-link" if local=>lookup::transcript_link(&self,b),
            "wiki-learning"=>wiki::policy(&self,b),
            "wiki"=>wiki::inspect(&self,token),
            "save"|"list"|"read"|"remove"=>notes::run(&self,b,token,None),
            _=>Err("잘못된 작업입니다.".into())
        }
    }
}
fn usage(root:&Path,bytes:&mut u64,notes:&mut u64)->Result<(),String>{
    let mut dirs=vec![root.to_owned()];
    while let Some(dir)=dirs.pop(){
        for entry in fs::read_dir(dir).map_err(|_|BAD)?{
            let p=entry.map_err(|_|BAD)?.path();
            if p.ends_with(".obsidian")||p.ends_with(".trash"){continue}
            let Some(meta)=history::files::plain(&p)else{continue};
            if meta.is_dir(){dirs.push(p)}
            else if meta.is_file(){
                *bytes+=meta.len();
                if p.extension().is_some_and(|s|s.eq_ignore_ascii_case("md")){*notes+=1}
            }
        }
    }
    Ok(())
}
