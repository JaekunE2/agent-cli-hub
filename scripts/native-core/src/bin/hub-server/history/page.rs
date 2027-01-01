use super::{V,json,reader::Reader,index::Index};
pub struct Page<'a>{
    pub token:Option<&'a str>,pub reader:Reader,pub index:&'a Index,pub edits:&'a V,pub meta:V,
}
impl Page<'_>{
    pub fn slice(&mut self,at:Option<usize>,limit:usize)->Option<V>{
        let n=self.index.positions.len();
        let (base,end)=match at{
            Some(i)=>(i.saturating_sub(40).min(n),i.saturating_add(40).min(n)),
            None=>(n.saturating_sub(limit.clamp(40,2000)),n),
        };
        let mut messages=Vec::with_capacity(end-base);
        for i in base..end{
            let offset=self.index.positions[i];
            let work=self.index.info.work.as_deref();
            let mut row=work.and_then(|w|w.generated(offset)).or_else(||self.reader.chat_message(offset,self.token))?;
            if let Some(w)=work{w.decorate(offset,&mut row)}
            if let Some(text)=self.edits[i.to_string()]["text"].as_str(){
                row["text"]=json!(text.chars().take(24000).collect::<String>());
                row["edited"]=json!(true)
            }
            if let Some(turn)=self.index.turns.get(&i){
                turn.decorate(&mut row);
                // Relay metadata omits cwd. Its usage disclosure needs a stable
                // key for the expanded row, never the local generation UUID.
                if self.meta.get("cwd").is_none(){
                    if let Some(id)=row["codexTurnId"].as_str(){
                        let hash=crate::schedule::storage::digest(id.as_bytes());
                        row["codexTurnId"]=json!(format!("turn-{}",&hash[..24]));
                    }
                }
            }
            messages.push(row)
        }
        let mut data=self.meta.clone();
        if data["agent"]=="codex"&&!messages.is_empty(){
            let rev=messages.iter().map(|m|m["codexUsage"].as_array().map_or_else(String::new,|rows|
                rows.iter().map(|r|format!("{}:null",r["events"])).collect::<Vec<_>>().join(",")))
                .collect::<Vec<_>>().join(";");
            data["usageRev"]=json!(rev);
        }
        data["messages"]=V::Array(messages);
        data["base"]=json!(base);
        data["total"]=json!(n);
        Some(data)
    }
}
