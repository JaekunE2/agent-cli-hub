pub(super) mod title;
mod tools;
use super::{V,json,clean};
#[derive(Default,Clone)]
pub struct Info{
    pub(super) work:Option<Box<super::work::Log>>,
    pub(super) usage:Option<Box<super::cost::Counters>>,
    pub(super) activity:Option<Box<super::extras::Activity>>,
    pub goal:super::goal::Goal,pub gemini:V,
    pub(super) title_rank:u8,pub(super) last_user_at:Option<u64>,
    pub(super) model:Option<super::model::Hint>,pub(super) declared_id:Option<String>,
    pub(super) sample_len:u64,pub(super) extended:bool,
    pub cwd:String,pub title:String,pub first:String,pub auto:bool,
    pub ide_only:bool,pub observed_dirs:Vec<String>,
}
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
pub(super) fn content(v:&V)->String{
    if let Some(s)=v.as_str(){return s.into()}
    v.as_array().into_iter().flatten().filter(|c|matches!(text(&c["type"]),"input_text"|"output_text"|"text"))
        .filter_map(|c|c["text"].as_str()).collect::<Vec<_>>().join("\n")
}
pub fn row(agent:&str,line:&[u8],info:&mut Info,complete:bool)->Option<V>{
    let e:V=serde_json::from_slice(line).ok()?;
    event(agent,&e,info,complete,24000)
}
pub(super) fn indexed(agent:&str,id:&str,line:super::work::Line,info:&mut Info)->Option<V>{
    let e:V=serde_json::from_slice(line.raw).ok()?;
    if let Some(next)=super::model::event(agent,id,&e){info.model=next}
    let mut msg=event(agent,&e,info,true,24000);
    let log=info.work.as_mut()?;
    log.event(agent,&e,line,&mut msg,&mut info.goal);
    log.update(&mut info.goal);
    msg
}
pub(crate) fn event(agent:&str,e:&V,info:&mut Info,complete:bool,limit:usize)->Option<V>{
    if complete{
        if let Some(s)=info.activity.as_mut(){s.observe(agent,e)}
        if let Some(usage)=info.usage.as_mut(){usage.observe(agent,e,&mut info.goal)}
    }
    let t=text(&e["type"]);
    let p=&e["payload"];
    let (role,raw,ts)=match agent{
        "codex"=>{
            let message=(t=="response_item"&&p["type"]=="message").then(||content(&p["content"]));
            if complete{info.goal.observe(e,message.as_deref())}
            if t=="session_meta"{
                info.declared_id=p.get("id").map(|v|v.as_str().filter(|s|super::files::valid(s)).unwrap_or("").to_owned());
                info.cwd=text(&p["cwd"]).into();
                let source=format!("{} {}",p["source"],p["originator"]).to_ascii_lowercase();
                info.auto=source.contains("subagent")||source.contains("exec");
            }
            if t!="response_item"{return None}
            match text(&p["type"]){
                "message"=>(text(&p["role"]),message?,&e["timestamp"]),
                "function_call"|"custom_tool_call"|"local_shell_call"=>{
                    ("assistant",tools::label(p),&e["timestamp"])
                }
                _=>return None,
            }
        }
        "agy"=>match t{
            "SYSTEM_MESSAGE" if info.first.is_empty()&&text(&e["content"]).contains("sender=")=>{
                info.auto=true;
                return None
            }
            "USER_INPUT"=>("user",super::agy::user(text(&e["content"])).into(),&e["created_at"]),
            "PLANNER_RESPONSE"=>("assistant",text(&e["content"]).into(),&e["created_at"]),
            _=>return None,
        },
        _=>{
            title::update(info,e);
            if e["isMeta"]==true||e["isSidechain"]==true||!matches!(t,"user"|"assistant"){return None}
            if complete&&agent=="claude"&&t=="assistant"{crate::projects::options::observed(text(&e["message"]["model"]))}
            if info.cwd.is_empty(){info.cwd=text(&e["cwd"]).into()}
            (t,content(&e["message"]["content"]),&e["timestamp"])
        }
    };
    if complete&&agent!="codex"{info.goal.transcript(agent,e,role,&raw,ts)}
    let body=clean::limited(role,&raw,limit).or_else(||{
        if role=="assistant"&&agent=="claude"{tools::assistant(&e["message"]["content"],limit)}else{None}
    })?;
    if role=="user"&&info.first.is_empty(){
        info.first=body.trim().lines().next()?.chars().take(160).collect()
    }
    Some(json!({"role":role,"text":body,"ts":ts.as_str().map(V::from).or_else(||ts.as_u64().map(V::from))}))
}
