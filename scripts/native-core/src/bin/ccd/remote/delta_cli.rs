use super::*;
use std::collections::HashMap;

#[derive(Debug,Clone,PartialEq,Eq)]
struct Turn{
    role:String,
    text:String,
}

async fn snap(c:&Client,sid:Option<&str>)->Result<V>{
    let path=match sid{
        Some(id) if !id.is_empty()=>format!("/api/delta/hub/snapshot?scope=selected&archived=1&session_id={}",encode(id)),
        _=>"/api/delta/hub/snapshot?scope=selected&archived=1".into(),
    };
    c.get(&path).await
}

fn find_session<'a>(sn:&'a V,q:&str)->Result<&'a V>{
    let matches:Vec<&V>=list(&sn["sessions"]).iter()
        .filter(|x|text(&x["id"]).starts_with(q)||text(&x["title"]).contains(q))
        .collect();
    if matches.is_empty(){return Err(format!("delta: no session matches \"{q}\" (ccd delta ls)"))}
    if matches.len()>1{return Err(format!("delta: \"{q}\" matches {} sessions — use more of the id",matches.len()))}
    Ok(matches[0])
}

fn collapse_events(events:&[V],all:bool)->Vec<Turn>{
    let mut out:Vec<Turn>=Vec::new();
    for e in events{
        let kind=text(&e["kind"]);
        if !matches!(kind,"user"|"delta"|"assistant")&&!(all&&kind=="system"){continue}
        let role=if kind=="delta"{"assistant"}else{kind};
        let txt=text(&e["text"]);
        if let Some(last)=out.last_mut(){
            if last.role=="assistant"&&role=="assistant"{
                last.text.push_str(txt);
                continue
            }
        }
        out.push(Turn{role:role.to_string(),text:txt.to_string()});
    }
    out
}

fn session_state<'a>(sn:&'a V,sid:&str,fallback:&'a str)->&'a str{
    list(&sn["sessions"]).iter()
        .find(|x|text(&x["id"])==sid)
        .map(|x|text(&x["state"]))
        .filter(|s|!s.is_empty())
        .unwrap_or(fallback)
}

pub(super) async fn run(c:&Client,a:&Args)->Result<()>{
    let sub=match a.pos(1){""=>"ls",s=>s};
    match sub{
        "ls"=>{
            let sn=snap(c,None).await?;
            if a.has("json"){print(&sn);return Ok(())}
            let mut by:HashMap<&str,Vec<&V>>=HashMap::new();
            for x in list(&sn["sessions"]){
                by.entry(text(&x["project_id"])).or_default().push(x);
            }
            for p in list(&sn["projects"]){
                let pid=text(&p["id"]);
                println!("📁 {}  ({})  project={pid}",text(&p["name"]),text(&p["path"]));
                let mut rows=by.remove(pid).unwrap_or_default();
                rows.sort_by(|a,b|text(&b["updated_at"]).cmp(text(&a["updated_at"])));
                for x in rows{
                    let short:String=text(&x["id"]).chars().take(8).collect();
                    println!("   {short}  {:<11} {}  {}",text(&x["state"]),text(&x["profile_id"]),text(&x["title"]));
                }
            }
            let runtimes:Vec<&str>=list(&sn["profiles"]).iter()
                .map(|p|text(&p["id"]))
                .filter(|id|!id.is_empty()&&!id.starts_with("demo-"))
                .collect();
            println!("runtimes: {}",runtimes.join(", "));
            Ok(())
        }
        "read"|"wait"=>{
            let q=a.pos(2);
            if q.is_empty(){return Err(format!("usage: ccd delta {sub} <session id|title>"))}
            let sn=snap(c,None).await?;
            let s=find_session(&sn,q)?;
            let sid=text(&s["id"]).to_string();
            let mut full=snap(c,Some(&sid)).await?;
            if sub=="wait"{
                let timeout_secs=if a.has("timeout"){a.number("timeout")?}else{1800};
                let started=std::time::Instant::now();
                while matches!(session_state(&full,&sid,""),"running"|"queued")&&started.elapsed().as_secs()<timeout_secs{
                    tokio::time::sleep(Duration::from_secs(5)).await;
                    full=snap(c,Some(&sid)).await?;
                }
            }
            if a.has("json"){print(&full);return Ok(())}
            let st=session_state(&full,&sid,text(&s["state"]));
            let turns=collapse_events(list(&full["events"]),a.has("all"));
            let show=if sub=="wait"||a.has("last"){turns.last().map(std::slice::from_ref).unwrap_or(&[])}else{turns.as_slice()};
            let title=text(&s["title"]);
            let header=if title.is_empty(){sid.as_str()}else{title};
            println!("# {header}  [{st}]  {}\n",text(&s["profile_id"]));
            for t in show{
                let label=match t.role.as_str(){"user"=>"▶ 요청","system"=>"· 시스템",_=>"◀ 답변"};
                println!("{label}\n{}\n",t.text);
            }
            Ok(())
        }
        "send"=>{
            let q=a.pos(2);
            if q.is_empty(){return Err("usage: ccd delta send <session> \"prompt\"".into())}
            let prompt=a.words.get(3..).unwrap_or_default().join(" ");
            if prompt.is_empty(){return Err("usage: ccd delta send <session> \"prompt\"".into())}
            let sn=snap(c,None).await?;
            let s=find_session(&sn,q)?;
            let running=matches!(text(&s["state"]),"running"|"queued");
            let endpoint=if running{"/api/delta/hub/queueadd"}else{"/api/delta/hub/run"};
            let r=c.post(endpoint,json!({
                "session_id":s["id"],
                "profile_id":s["profile_id"],
                "prompt":prompt,
                "request_origin":{"source":"composer"},
                "attachment_ids":[]
            })).await?;
            let short:String=text(&s["id"]).chars().take(8).collect();
            output(a,&r,&format!("{} → {short} {}   (ccd delta wait {short})",if running{"queued"}else{"sent"},text(&s["title"])));
            Ok(())
        }
        "new"=>{
            let q=a.pos(2);
            if q.is_empty(){return Err("usage: ccd delta new <project name|id> [\"first prompt\"] [--runtime claude-local|codex-local|mlx-local]".into())}
            let sn=snap(c,None).await?;
            let proj=list(&sn["projects"]).iter()
                .find(|p|text(&p["id"])==q||text(&p["name"])==q||text(&p["name"]).contains(q))
                .ok_or_else(||format!("delta: no project \"{q}\""))?;
            let profile_id=a.or("runtime","claude-local");
            let r=c.post("/api/delta/hub/sessions",json!({"profile_id":profile_id,"project_id":proj["id"]})).await?;
            let sid=["session_id","id"].into_iter()
                .map(|k|text(&r[k]))
                .find(|s|!s.is_empty())
                .or_else(||{
                    let s=text(&r["session"]["id"]);
                    (!s.is_empty()).then_some(s)
                });
            let first=a.words.get(3..).unwrap_or_default().join(" ");
            if !first.is_empty(){
                if let Some(id)=sid{
                    c.post("/api/delta/hub/run",json!({
                        "session_id":id,
                        "profile_id":profile_id,
                        "prompt":first,
                        "request_origin":{"source":"composer"},
                        "attachment_ids":[]
                    })).await?;
                }
            }
            let sid_label=sid.map(str::to_string).unwrap_or_else(||r.to_string().chars().take(200).collect());
            let suffix=if first.is_empty(){""}else{" — first request sent"};
            output(a,&r,&format!("new session {sid_label} in {} ({profile_id}){suffix}",text(&proj["name"])));
            Ok(())
        }
        "stop"=>{
            let q=a.pos(2);
            if q.is_empty(){return Err("usage: ccd delta stop <session>".into())}
            let sn=snap(c,None).await?;
            let s=find_session(&sn,q)?;
            let r=c.post("/api/delta/hub/stop",json!({"session_id":s["id"],"operation_id":s["operation_id"]})).await?;
            let short:String=text(&s["id"]).chars().take(8).collect();
            output(a,&r,&format!("stop requested: {short}"));
            Ok(())
        }
        _=>Err("delta subcommands: ls | read <session> [--last] | send <session> \"prompt\" | wait <session> [--timeout s] | new <project> [\"prompt\"] [--runtime …] | stop <session>".into()),
    }
}

#[cfg(test)]
mod tests{
    use super::*;

    #[test]
    fn find_session_matches_id_prefix_or_title_and_rejects_ambiguous(){
        let sn=json!({
            "sessions":[
                {"id":"abc12345-0000","title":"train llama"},
                {"id":"abc99999-0000","title":"eval qwen"}
            ]
        });
        assert_eq!(find_session(&sn,"abc123").unwrap()["id"],"abc12345-0000");
        assert_eq!(find_session(&sn,"qwen").unwrap()["id"],"abc99999-0000");
        assert!(find_session(&sn,"abc").unwrap_err().contains("matches 2 sessions"));
        assert!(find_session(&sn,"missing").unwrap_err().contains("no session matches"));
    }

    #[test]
    fn collapse_events_merges_assistant_deltas_and_filters_system(){
        let events=vec![
            json!({"kind":"system","text":"init"}),
            json!({"kind":"user","text":"hi"}),
            json!({"kind":"delta","text":"hel"}),
            json!({"kind":"delta","text":"lo"}),
            json!({"kind":"assistant","text":"!"}),
            json!({"kind":"tool","text":"ignored"}),
        ];
        assert_eq!(collapse_events(&events,false),vec![
            Turn{role:"user".into(),text:"hi".into()},
            Turn{role:"assistant".into(),text:"hello!".into()},
        ]);
        assert_eq!(collapse_events(&events,true),vec![
            Turn{role:"system".into(),text:"init".into()},
            Turn{role:"user".into(),text:"hi".into()},
            Turn{role:"assistant".into(),text:"hello!".into()},
        ]);
    }
}
