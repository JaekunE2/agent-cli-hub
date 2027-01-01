use super::{V,json,Params,files,index,catalog,page::Page,policy,pack};
use crate::remote_rows::hash;
pub fn read(q:&Params,remote:bool)->Option<V>{read_for(q,remote,None)}
pub(super) fn read_for(q:&Params,remote:bool,token:Option<&str>)->Option<V>{
    let id=q.get("id").filter(|id|files::valid(id))?;
    let policy=policy::read()?;
    if policy.hidden.contains(id){return Some(json!({"hidden":true,"error":"허브에서 제거한 대화 기록입니다."}))}
    let Some(src)=catalog::lookup(id)else{
        // A new Claude ID is reserved before its first history file exists.
        let term=q.get("termId").filter(|t|token.is_some()&&!t.is_empty()&&t.len()<=120)?;
        return Some(json!({"pendingLookup":[term,id]}))
    };
    let src=&src;
    // Artifact discovery reads assistant links through the same index.
    let runs=token.map(|_|crate::projects::details::verification::artifact::Runs::load(id));
    let index=index::get(src)?;
    let mut idx=index.lock().ok()?;
    let (reader,stamp,created)=idx.refresh(src)?;
    if token.is_some(){super::changes::opened(src,(reader.len(),stamp,created));}
    if token.is_some()&&!idx.info.auto{
        if let Some(owner)=policy.owners.get(id){crate::projects::usage::note(id,owner)}
    }
    let number=|name:&str|q.get(name).and_then(|v|v.parse::<usize>().ok());
    let at=number("at");
    let limit=number("limit").unwrap_or(120);
    let resume=number("resume");
    let edits=&policy.branches["msgEdits"][id];
    let summary=(src.agent=="agy").then(||{
        let mut info=super::parse::Info{first:idx.info.first.clone(),..Default::default()};
        super::agy::enrich(src,&mut info);
        info
    });
    let info=summary.as_ref().unwrap_or(&idx.info);
    let mut meta=json!({"title":policy.title(id,info),"agent":src.agent,"size":reader.len(),
        "lineage":policy.lineage(id),"capabilities":{
            "canNativeFork":matches!(src.agent,"codex"|"claude"),
            "canRewindEdit":!remote&&src.agent=="claude","canEditSource":!remote&&matches!(src.agent,"codex"|"claude")}});
    if !remote{meta["cwd"]=json!(info.cwd)}
    super::agy::describe(&mut meta,info,remote);
    let events=super::terminal_events::read(id);
    let revision=runs.as_ref().map(|r|r.revision());
    let tag=hash(&serde_json::to_vec(&(id,remote,stamp,created,at,limit,resume,&meta,edits,events.as_deref(),revision)).ok()?);
    if q.get("ifTag")==Some(&tag){return Some(json!({"unchanged":true,"etag":tag}))}
    if let Some(token)=token.filter(|_|src.agent=="codex"){meta["sessionGoal"]=idx.info.goal.objective(token)}
    if let Some(cost)=idx.info.usage.as_deref().and_then(|v|v.view(src.agent)){meta["tokenCost"]=cost}
    let mut page=Page{token,reader,index:&idx,edits,meta};
    let mut data=page.slice(at,limit)?;
    if let Some(i)=resume.filter(|&i|at.is_none()&&(i as u64)<data["base"].as_u64().unwrap_or(0)){
        data["readingPage"]=page.slice(Some(i),80)?;
    }
    if let Some(events)=events{
        super::terminal_events::attach(&mut data,&events);
        if let Some(page)=data.get_mut("readingPage"){super::terminal_events::attach(page,&events)}
    }
    if let Some(runs)=runs{
        runs.attach(id,&mut data,remote);
        if let Some(page)=data.get_mut("readingPage"){runs.attach(id,page,remote)}
    }
    data["etag"]=json!(tag);
    pack(&format!("chat:{remote}:{id}"),q,&mut data,"messages");
    Some(data)
}
