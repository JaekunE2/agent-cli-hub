use super::*;
use std::sync::Arc;
type Rows=Vec<Arc<V>>;
static USAGE:Mutex<Rows>=Mutex::new(Vec::new());
pub(super) fn snapshot()->Rows{USAGE.lock().map(|v|v.clone()).unwrap_or_default()}

fn provider(a:&V)->Option<&'static str>{
    match s(&a["provider"]).to_ascii_lowercase().as_str(){
        "claude"|"anthropic"=>Some("claude"),
        "chatgpt"|"codex"|"openai"=>Some("codex"),
        "gemini"=>Some("agy"),
        _=>None
    }
}
fn credits(a:&V)->bool{
    a["codexHasCredits"].as_bool().unwrap_or_else(||list(&a["notes"]).iter().take(20).any(|n|{
        matches!(s(n),"크레딧 무제한"|"Unlimited credits")||
            s(n).strip_prefix("남은 크레딧:").or_else(||s(n).strip_prefix("Remaining credits:")).is_some_and(|x|
            x.trim().replace(',',"").parse::<f64>().is_ok_and(|n|n.is_finite()&&n>0.))
    }))
}
pub(crate) fn observe_usage(data:&V){
    let found=parse(data);
    if let Ok(mut rows)=USAGE.lock(){*rows=found}
}
pub(super) fn parse(data:&V)->Rows{
    let mut found=vec![];
    let mut identities:Vec<(&str,&str,&str)>=vec![];
    if data["available"]==true&&data["stale"]!=true{
        for a in list(&data["accounts"]).iter().take(200){
            let Some(agent)=provider(a)else{continue};
            let at=a["fetchedAt"].as_str().unwrap_or(s(&data["generatedAt"]));
            if !recent(at)||!a["ok"].is_boolean(){continue}
            let limited=list(&a["notes"]).iter().take(20).any(|v|{
                let text=s(v).to_ascii_lowercase();
                ["한도에 도달","rejected","limit reached"].iter().any(|k|text.contains(k))
            });
            let mut row=json!({"id":a["id"],"agent":agent,"ok":a["ok"],"at":at,
                "limited":limited,"credits":agent=="codex"&&credits(a),
                "defaultClaude":agent=="claude"&&a["live"]==true&&s(&a["label"]).contains("Claude Code")});
            row["meters"]=V::Array(list(&a["meters"]).iter().take(40).map(|m|view::pick(m,"name usedPercent")).collect());
            let email=s(&a["email"]).trim();
            let plan=crate::dashboard::account_plan(s(&a["plan"]));
            row["plan"]=plan.into();
            let label=s(&a["label"]);
            let name=if crate::dashboard::default_label(label)||label==a["id"].as_str().unwrap_or(""){email}else{label};
            if !name.is_empty(){
                row["label"]=crate::store::accounts::display_name(name,s(&a["id"]),agent,found.len()).into();
            }
            if !email.is_empty(){
                let i=identities.iter().position(|(k,e,p)|*k==agent&&email.eq_ignore_ascii_case(e)&&p.eq_ignore_ascii_case(plan))
                    .unwrap_or_else(||{identities.push((agent,email,plan));identities.len()-1});
                row["alias"]=json!(i);
            }
            found.push(Arc::new(row))
        }
    }
    found
}
pub(super) fn get(rows:&Rows,agent:&str,id:&str,default:bool)->Option<Arc<V>>{
    let mut candidates=rows.iter().filter(|a|a["agent"]==agent&&if default{
        match agent{"codex"=>a["id"]=="auto-codex","claude"=>a["defaultClaude"]==true,_=>false}
    }else{a["id"]==id});
    let row=candidates.next()?;
    (candidates.next().is_none()&&recent(s(&row["at"]))).then(||row.clone())
}
