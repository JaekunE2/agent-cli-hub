use super::*;

impl store::Saved{
    pub(super) fn claim(&mut self,v:&V,sub:&V,owner:&str,now:u64,terms:&[V])->Result<V,Reply>{
        if v["confirmed"]!=true||v["action"]!="reply"||!self.devices.contains(sub)||
           v.as_object().is_none_or(|o|o.keys().any(|k|!matches!(k.as_str(),
           "subscription"|"action"|"confirmed"|"replyId"|"target"|"text"))){return Err(denied())}
        let message=text(&v["text"]).trim();
        if message.is_empty()||message.encode_utf16().count()>1000||
           message.chars().any(|c|c.is_control()&&c!='\n')||
           message.lines().any(|s|s.trim_start().starts_with(['/', '!', '@'])){
            return Err(error(Code::BAD_REQUEST,"reply-text"))
        }
        let id=text(&v["replyId"]);
        let target=text(&v["target"]).strip_prefix("term:").ok_or_else(expired)?;
        let g=self.grants.for_owner(sub,owner,now).ok_or_else(denied)?;
        let ticket=g.pending.iter().find(|n|n.turn.id==target&&n.id==id&&n.until>now).ok_or_else(expired)?;
        let t=ticket.turn.clone();
        // Consume across devices under the same lock, even when delivery is uncertain.
        for g in self.grants.0.values_mut(){g.pending.retain(|n|n.id!=id)}
        if !terms.iter().filter_map(notice::Turn::ready).any(|v|v==t){return Err(expired())}
        Ok(json!({"id":t.id,"expectedSessionId":t.sid,"expectedStartedAt":t.start,
            "deliveryId":id,"text":message,"submit":true}))
    }
}
