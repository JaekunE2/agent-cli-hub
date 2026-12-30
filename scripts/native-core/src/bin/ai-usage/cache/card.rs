use super::*;
pub async fn get(s:&App,a:&V)->V{
    let kind=text(&a["type"]);
    let name=match kind{
        "claude"|"claude-token"=>"Claude","cursor"=>"Cursor","codex"=>"ChatGPT",
        "openai-api"=>"OpenAI API","gemini"=>"Gemini","meshy"=>"Meshy",_=>kind
    };
    let label=a["label"].as_str().filter(|x|!x.is_empty()).unwrap_or(name);
    let mut out=json!({"id":a["id"],"type":kind,"provider":name,"label":label,
        "source":a["source"],"live":store::live(a),"hasSecret":false});
    match fetch::provider(s,a).await{
        Ok(data)=>{
            out["ok"]=json!(true);
            out["notes"]=json!([]);
            for k in ["plan","email","meters","notes","billing","codexHasCredits"]{
                if let Some(v)=data.get(k){out[k]=v.clone()}
            }
        }
        Err(e)=>{out["ok"]=json!(false);out["error"]=json!(e)}
    }
    out["fetchedAt"]=json!(now());
    out
}
pub fn agy(s:&App)->Option<V>{
    let q=store::read(&s.hub.join("agy-quota.json")).ok()?;
    let mut meters=vec![];
    for g in rows(&q["groups"]){
        for (k,suffix) in [("fiveH",lang(s.en,"5시간","5h")),("weekly",lang(s.en,"주간","Weekly"))]{
            if let Some(p)=num(&g[k]){
                let mut m=json!({"name":format!("{} {suffix}",text(&g["name"])),"usedPercent":p,
                    "detail":text(&g[format!("{k}Reset")])});
                if let Some(t)=g[format!("{k}ResetAt")].as_str(){m["resetsAt"]=json!(t)}
                meters.push(m)
            }
        }
    }
    if meters.is_empty(){return None}
    Some(json!({"id":"agy-cli","type":"agy","provider":"Antigravity","label":"Antigravity IDE / CLI",
        "plan":"agy /usage","email":text(&q["account"]),"source":"auto","live":true,"hasSecret":false,
        "ok":true,"meters":meters,"notes":[],"fetchedAt":q["fetchedAt"].as_str().map(str::to_owned).unwrap_or_else(now)}))
}
