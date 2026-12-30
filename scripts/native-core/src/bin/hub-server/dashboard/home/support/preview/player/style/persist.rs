use super::*;
use std::sync::Mutex;
static WRITE:Mutex<()>=Mutex::new(());
impl Player{
    pub async fn persist_css(&mut self,sheet:&str)->Result<()>{
        if !self.styled()||!sheet.is_empty()&&!sheet.ends_with(".css"){return Err(BAD)}
        self.entry_frame().await?;
        for (s,_) in self.draft.rules.keys(){
            self.browser.find(s).await.map_err(|_|CONFLICT)?;
        }
        let name=if sheet.is_empty(){self.entry.clone()}else{sheet.to_string()};
        let stamp=*self.draft.files.get(&name).ok_or(BAD)?;
        if self.sources().await?.get(&name)!=Some(&stamp){return Err(CONFLICT)}
        let dir=self.dir.clone();
        let binding=self.binding.clone();
        let rules=self.draft.rules.values().cloned().collect::<Vec<_>>();
        let file=name.clone();
        let next=tokio::task::spawn_blocking(move||{
            let _guard=WRITE.lock().map_err(|_|IO)?;
            if site::binding(&dir)?!=binding{return Err(CONFLICT)}
            let (_,bytes)=site::asset(&dir,&file).ok_or(CONFLICT)?;
            if digest(&bytes)!=stamp{return Err(CONFLICT)}
            let raw=std::str::from_utf8(&bytes).map_err(|_|BAD)?;
            let nl=if raw.contains("\r\n"){"\r\n"}else{"\n"};
            let css=format!("{nl}{}{nl}",rules.join(nl));
            let mut result=raw.to_owned();
            if file.ends_with(".css"){result.push_str(&css)}
            else{
                let re=regex::Regex::new(r"(?i)</head\s*>").map_err(|_|IO)?;
                let start=re.find(raw).ok_or(BAD)?.start();
                result.insert_str(start,&format!("<style>{css}</style>{nl}"));
            }
            let limit=if file.ends_with(".css"){2<<20}else{16<<20};
            if result.len()>limit{return Err(BAD)}
            crate::library::files::edit(&dir.join(&file),result.as_bytes(),&bytes).map_err(|_|CONFLICT)?;
            Ok(digest(result.as_bytes()))
        }).await.map_err(|_|IO)??;
        self.draft.files.insert(name.clone(),next);
        self.served.lock().map_err(|_|IO)?.insert(name,next);
        self.draft.rules.clear();
        self.draft.sheet=None;
        Ok(())
    }
}
