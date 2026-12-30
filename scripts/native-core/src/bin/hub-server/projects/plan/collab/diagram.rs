use super::*;
use std::collections::BTreeMap;
pub(super) fn make(c:&Room)->V{
    let mut nodes=BTreeMap::new();
    let mut edges=BTreeMap::new();
    let mut history=vec![];
    for m in rows(&c.b["messages"]){
        if m["delivery"]["deliveredAt"].as_u64().unwrap_or(0)==0&&
            !matches!(text(&m["status"]),"answered"|"rejected"|"in_progress"|"manual_ack"){continue}
        let a=text(&m["from"]["sessionId"]);
        let b=text(&m["to"]["sessionId"]);
        if !valid(a)||!valid(b){continue}
        for (k,sid) in [("from",a),("to",b)]{
            let member=c.people.iter().find(|v|v["sessionId"]==sid).unwrap_or(&m[k]);
            nodes.entry(sid).or_insert_with(||view::pick(member,"sessionId agent role taskId"));
        }
        let mut row=view::pick(m,"id kind threadId questionId inReplyTo subject status round");
        row["at"]=m["createdAt"].clone();
        for key in ["from","to"]{
            for k in ["sessionId","agent","role"]{
                let field=format!("{key}{}{}",k[..1].to_uppercase(),&k[1..]);
                row[field]=m[key][k].clone()
            }
        }
        let edge=edges.entry((a,b)).or_insert_with(||json!({"fromSessionId":a,"toSessionId":b,
            "fromAgent":m["from"]["agent"],"toAgent":m["to"]["agent"],
            "count":0,"questions":0,"replies":0,"lastAt":0,"statuses":{}}));
        for k in ["count",if m["kind"]=="question"{"questions"}else{"replies"}]{inc(&mut edge[k])}
        inc(&mut edge["statuses"][text(&m["status"])]);
        let last=m["updatedAt"].as_u64().or_else(||m["createdAt"].as_u64()).unwrap_or(0);
        edge["lastAt"]=json!(edge["lastAt"].as_u64().unwrap_or(0).max(last));
        history.push(row);
    }
    history.sort_by_key(|v|v["at"].as_u64().unwrap_or(0));
    json!({"projectId":c.p["id"],"nodes":nodes.into_values().collect::<Vec<_>>(),
        "edges":edges.into_values().collect::<Vec<_>>(),"timeline":history,"recordedOnly":true})
}
fn inc(v:&mut V){*v=json!(v.as_u64().unwrap_or(0)+1)}
