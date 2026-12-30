use super::*;
impl Tagged{
    pub(in crate::history::goal) fn report(&mut self,text:&str,at:i64)->bool{
        if !text.contains("[[HUB_PROGRESS|"){return false}
        let mut fence="";
        let mut changed=false;
        for line in text.lines().map(str::trim){
            if !fence.is_empty(){
                if line==fence{fence=""}
                continue
            }
            if line.starts_with("~~~")||line.starts_with("```"){
                fence=&line[..line.bytes().take_while(|b|*b==line.as_bytes()[0]).count()];
                continue
            }
            let Some(raw)=line.strip_prefix("[[HUB_PROGRESS|").and_then(|s|s.strip_suffix("]]"))else{continue};
            let mut parts=raw.splitn(3,'|');
            if parts.next()!=self.row["requestId"].as_str(){continue}
            let percent=match parts.next(){
                Some("?")=>V::Null,
                Some(s)=>match s.parse::<u8>(){
                    Ok(n) if n<=100&&s==n.to_string()=>json!(n),
                    _=>continue,
                },
                None=>continue,
            };
            let Some(msg)=parts.next().filter(|m|m.encode_utf16().count()<=300&&!m.chars().any(char::is_control))else{continue};
            let clean=crate::redaction::clean(msg,"").replace(['\u{202a}','\u{202b}','\u{202c}','\u{202d}','\u{202e}',
                '\u{2066}','\u{2067}','\u{2068}','\u{2069}']," ");
            let message:String=clean.trim().chars().take(180).collect();
            if message.is_empty(){continue}
            self.acknowledged=true;
            if percent==100{
                if self.candidate.as_ref()==Some(&message){continue}
                self.candidate=Some(message);
                self.row["confirming"]=json!(true);
                changed=true;
                continue
            }
            if self.row["history"].as_array().is_some_and(|h|h.iter().any(|v|v["percent"]==percent&&v["message"]==message)){continue}
            self.candidate=None;
            if let Some(row)=self.row.as_object_mut(){row.remove("confirming");}
            self.record(at,percent,message);
            changed=true
        }
        changed
    }
}
