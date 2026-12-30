use super::{V,json,Info,Params,policy::Policy};

fn text(m:&V)->String{
    m["parts"].as_array().into_iter().flatten()
        .filter(|p|p["thought"].is_null()||p["thought"]==false)
        .filter_map(|p|p["text"].as_str()).collect()
}
fn field(v:&V,n:usize)->String{v.as_str().unwrap_or("").chars().take(n).collect()}
pub fn info(c:&V)->Info{
    let first=&c["contents"][0];
    let mut first_line:String=text(first).lines().next().unwrap_or("").chars().take(100).collect();
    if first_line.is_empty(){first_line=field(&first["attachments"][0]["name"],100)}
    let title=if first_line.is_empty(){"새 대화".into()}else{first_line.clone()};
    let gemini=json!({"id":c["id"],"model":field(&c["model"],120),"updatedAt":c["updatedAt"].as_u64(),
        "group":field(&c["group"],128),"readOnly":true,"cli":!c["cli"].is_null()&&c["cli"]!=false,
        "hasReply":c["contents"].as_array().and_then(|a|a.last()).is_some_and(|m|m["role"]=="model")});
    Info{first:first_line,title,gemini,cwd:field(&c["cwd"],1024),..Info::default()}
}
pub fn summary(i:Info,remote:bool,rules:&Policy)->V{
    let title=rules.title(i.gemini["id"].as_str().unwrap_or(""),&i);
    let mut out=i.gemini;
    out["title"]=json!(title);
    if !remote{out["cwd"]=json!(i.cwd)}
    out
}
pub fn detail(q:&Params,remote:bool,api:bool,c:&V,rules:&Policy)->Option<V>{
    let mut out=summary(info(c),remote,rules);
    if out["cli"]==true{return None}
    let rows=c["contents"].as_array()?;
    let n=rows.len();
    let num=|key:&str|q.get(key).and_then(|s|s.parse::<usize>().ok());
    let (base,end)=if api{(0,n)}else if let Some(i)=num("at"){
        (i.saturating_sub(40).min(n),i.saturating_add(40).min(n))
    }else{(n.saturating_sub(num("limit").unwrap_or(120).clamp(40,2000)),n)};
    let mut messages=Vec::new();
    for m in &rows[base..end]{
        let role=match m["role"].as_str()?{"user"=>"user","model"=>"assistant",_=>return None};
        let mut body=text(m);
        if role=="user"&&body.is_empty(){body=field(&m["attachments"][0]["name"],100)}
        messages.push(json!({"role":role,"text":body}))
    }
    out["messages"]=V::Array(messages);
    out["agent"]=json!("gemini");
    out["base"]=json!(base);
    out["total"]=json!(n);
    Some(out)
}
