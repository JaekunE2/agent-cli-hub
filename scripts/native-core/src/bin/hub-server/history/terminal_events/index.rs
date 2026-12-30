use super::*;
type Store=(Arc<V>,Arc<V>,HashMap<String,Arc<Vec<V>>>);
static INDEX:Mutex<Option<Store>>=Mutex::new(None);
fn note(row:&V,legacy:bool)->Option<V>{
    let kind=text(&row["kind"]);
    let body=text(&row["text"]);
    let at=if legacy{time(&row["ts"])?}else{row["at"].as_i64()?};
    if !(0..=253402300799999).contains(&at){return None}
    let label=match kind{
        "setting"=>{
            let value=body.trim_start_matches("⚙ [터미널 변경] ");
            if value.len()>240||!["모델","추론","모드"].iter().any(|s|value.starts_with(s))||
                !value.chars().all(|c|c.is_alphanumeric()||" :·._-".contains(c)){return None}
            crate::redaction::clean(value,"")
        }
        "question" if legacy=>"터미널에서 선택을 요청했습니다.".into(),
        "selection" if legacy=>{
            let pref=body.strip_prefix("✓ [터미널 선택] ")?;
            let n=pref.chars().next()?.to_digit(10)?;
            format!("{n}번 선택")
        }
        "selection" if body.len()<60&&body.ends_with("번 선택")=>body.to_owned(),
        _=>return None
    };
    let english=match kind{
        "selection"=>format!("Selected option {}",label.split('번').next()?.split_whitespace().last()?.parse::<u8>().ok()?),
        "question"=>"Terminal requested a selection.".into(),
        _=>label.replace("모델","Model").replace("추론","Reasoning").replace("모드","Mode").replace("기본값","Default")
    };
    Some(json!({"at":at,"kind":kind,"text":label,"textEn":english}))
}
fn build(old:Arc<V>,new:Arc<V>)->Store{
    let mut rows=HashMap::<String,Arc<Vec<V>>>::new();
    for (data,legacy) in [(&old,true),(&new,false)]{
        for row in data["events"].as_array().into_iter().flatten().rev().take(2000){
            let id=text(&row["sessionId"]);
            if !files::valid(id){continue}
            let Some(event)=note(row,legacy)else{continue};
            let list=rows.entry(id.to_owned()).or_default();
            if list.len()<80{Arc::make_mut(list).push(event)}
        }
    }
    for items in rows.values_mut(){
        let data=Arc::make_mut(items);
        data.sort_by_key(|v|v["at"].as_i64());
        data.dedup()
    }
    (old,new,rows)
}
pub(in crate::history) fn read(id:&str)->Option<Arc<Vec<V>>>{
    let old=policy::load(LEGACY).unwrap_or_default();
    let new=policy::load(NEW)?;
    let mut cache=INDEX.lock().ok()?;
    if !cache.as_ref().is_some_and(|c|Arc::ptr_eq(&c.0,&old)&&Arc::ptr_eq(&c.1,&new)){
        *cache=Some(build(old,new));
    }
    cache.as_ref()?.2.get(id).cloned()
}
