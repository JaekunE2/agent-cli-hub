use super::*;
use crate::client::HudError;
use futures_util::future::join_all;
use std::collections::{HashMap,HashSet};
use std::sync::{Arc,atomic::{AtomicI64,Ordering}};
use std::time::Instant;
use tokio::sync::Mutex;

mod days;

#[derive(Clone,Copy,PartialEq,Eq)]
enum Group{Wait,Reply,Review,Busy}

#[derive(Clone)]
struct Item{
    label:&'static str,
    term:Option<String>,
    minutes:Option<i64>,
    elapsed:Option<i64>,
    disabled:bool,
    percent:Option<u64>,
    started_at:Option<i64>,
}

impl Item{
    fn new(label:&'static str)->Self{
        Self{label,term:None,minutes:None,elapsed:None,disabled:false,percent:None,started_at:None}
    }
    fn record_wait(&mut self,elapsed:i64){
        self.minutes=Some(elapsed/60_000);
        self.elapsed=Some(elapsed);
    }
    fn to_public(&self)->V{
        let mut obj=serde_json::Map::new();
        obj.insert("label".into(),json!(self.label));
        if let Some(ref term)=self.term{obj.insert("term".into(),json!(term));}
        if let Some(minutes)=self.minutes{obj.insert("minutes".into(),json!(minutes));}
        if let Some(percent)=self.percent{obj.insert("percent".into(),json!(percent));}
        if let Some(started_at)=self.started_at{obj.insert("startedAt".into(),json!(started_at));}
        V::Object(obj)
    }
}

struct ChatRef{
    id:String,
    index:usize,
    label:&'static str,
}

#[derive(Default)]
struct Chats{
    question:Vec<ChatRef>,
    answer:Vec<ChatRef>,
}

struct Work{
    at:i64,
    wait_count:u64,
    reply_count:u64,
    review_count:u64,
    busy_count:u64,
    wait:Vec<Item>,
    reply:Vec<Item>,
    review:Vec<Item>,
    busy:Vec<Item>,
}

fn is_term_digits(s:&str)->bool{
    (1..=12).contains(&s.len())&&s.bytes().all(|b|b.is_ascii_digit())
}

fn term_id_str(v:&V)->Option<String>{
    if let Some(s)=v.as_str(){
        return is_term_digits(s).then(||s.to_owned());
    }
    v.as_u64().map(|n|n.to_string()).filter(|s|is_term_digits(s))
}

fn valid_chat_id(id:&str)->bool{
    let bytes=id.as_bytes();
    if bytes.is_empty()||bytes.len()>200{return false}
    let first=bytes[0];
    if !(first.is_ascii_alphanumeric()||first==b'_'||first==b'-'){return false}
    bytes[1..].iter().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'_'|b'-'|b'.'))
}

fn safe_pos_i64(v:&V)->Option<i64>{
    v.as_i64().filter(|&n|n>0).or_else(||v.as_u64().filter(|&n|n>0&&n<=9_007_199_254_740_991).map(|n|n as i64))
}

fn current_state(t:&V)->Option<(Group,&'static str)>{
    if !t["exited"].is_null()||t["status"]=="exited"||t["internalSession"]==true
        ||t["projectMerge"]==true||t["startupHandling"]==true||t["startupBlock"]=="hooks-running"
    {
        return None;
    }
    let qstate=t["queuedChatState"].as_str().unwrap_or("");
    if matches!(qstate,"not-sent"|"uncertain"){return Some((Group::Wait,"전송 확인"))}
    if t["responseKind"]=="approval"{return Some((Group::Wait,"승인 필요"))}
    if t["responseKind"]=="selection"{return Some((Group::Wait,"선택 필요"))}
    if let Some(block)=t["startupBlock"].as_str().filter(|s|!s.is_empty()){
        return Some((Group::Wait,if block=="login"{"로그인 필요"}else{"시작 확인"}));
    }
    if t["needsInput"]==true{return Some((Group::Wait,"입력 필요"))}
    let stall_label=t["stallReason"]["label"].as_str().unwrap_or("");
    let stall_code=t["stallReason"]["code"].as_str().unwrap_or("");
    if !stall_label.is_empty()&&!matches!(stall_code,"aborted"|"test_fail"){
        return Some((Group::Wait,"상태 확인"));
    }
    if t["directBusy"]==true||t["status"]=="busy"||t["turnActive"]==true||
        t["status"]=="unknown"&&t["observedTurn"]=="busy"&&t["restoring"]!=true{
        return Some((Group::Busy,"진행 중"))
    }
    if t["unreadDone"]==true{return Some((Group::Reply,"새 답변"))}
    None
}

fn review_label(kind:&str)->&'static str{
    match kind{
        "projects"=>"프로젝트 검토",
        "schedules"=>"예약 확인",
        "recent"=>"산출물 검증",
        "chbook"=>"공유 이슈",
        "hub-issue"=>"허브 오류",
        _=>"알림 확인",
    }
}

fn collect(snapshot:&V,now:i64,mut chats:Option<&mut Chats>)->Result<Work>{
    let terms=snapshot["terms"].as_array().ok_or_else(||"Hub snapshot unavailable".to_string())?;
    let attention=snapshot["attention"].as_array().ok_or_else(||"Hub snapshot unavailable".to_string())?;
    let active_chats=snapshot["activeApiChats"].as_array().ok_or_else(||"Hub snapshot unavailable".to_string())?;
    let mut work=Work{
        at:now,
        wait_count:0,reply_count:0,review_count:0,busy_count:0,
        wait:Vec::new(),reply:Vec::new(),review:Vec::new(),busy:Vec::new(),
    };
    let add=|work:&mut Work,group:Group,label:&'static str,t:Option<&V>|->usize{
        let mut row=Item::new(label);
        if let Some(t)=t{
            row.term=term_id_str(&t["id"]);
            if group==Group::Wait{
                if let Some(since)=safe_pos_i64(&t["attentionSince"]).filter(|&s|s<=now){
                    row.record_wait(now-since);
                }
            }
        }
        match group{
            Group::Wait=>{work.wait_count+=1;let idx=work.wait.len();work.wait.push(row);idx}
            Group::Reply=>{work.reply_count+=1;let idx=work.reply.len();work.reply.push(row);idx}
            Group::Review=>{work.review_count+=1;let idx=work.review.len();work.review.push(row);idx}
            Group::Busy=>{work.busy_count+=1;let idx=work.busy.len();work.busy.push(row);idx}
        }
    };
    for t in terms{
        if let Some((group,label))=current_state(t){
            add(&mut work,group,label,Some(t));
        }
    }
    let mut waiting:HashSet<String>=active_chats.iter()
        .filter(|c|c["internalSession"]==true)
        .filter_map(|c|c["sessionId"].as_str().filter(|s|!s.is_empty()).map(ToOwned::to_owned))
        .collect();
    let mut add_chat=|work:&mut Work,waiting:&mut HashSet<String>,id:&str,question:bool|{
        if waiting.contains(id){return}
        waiting.insert(id.to_owned());
        let label=if question{"답변할 질문"}else{"답변 필요"};
        let idx=add(work,Group::Wait,label,None);
        if let Some(c)=chats.as_deref_mut(){
            let bucket=if question{&mut c.question}else{&mut c.answer};
            if bucket.len()<8&&valid_chat_id(id){
                bucket.push(ChatRef{id:id.to_owned(),index:idx,label});
            }
        }
    };
    for a in attention{
        let kind=a["kind"].as_str().unwrap_or("");
        if kind=="structured"{
            add_chat(&mut work,&mut waiting,a["id"].as_str().unwrap_or(""),true);
        }else{
            add(&mut work,Group::Review,review_label(kind),None);
        }
    }
    for c in active_chats{
        let sid=c["sessionId"].as_str().unwrap_or("");
        if c["internalSession"]==true||waiting.contains(sid){continue}
        match c["status"].as_str().unwrap_or(""){
            "waiting"=>add_chat(&mut work,&mut waiting,sid,false),
            "working"|"stopping"=>{add(&mut work,Group::Busy,"진행 중",None);}
            _=>{}
        }
    }
    Ok(work)
}

const REASON_FIELDS:&[(&str,&str)]=&[
    ("승인 필요","approval"),
    ("선택 필요","selection"),
    ("로그인 필요","login"),
    ("입력 필요","input"),
    ("답변 필요","answer"),
    ("답변할 질문","question"),
    ("전송 확인","delivery"),
    ("시작 확인","startup"),
    ("상태 확인","status"),
];

fn reason_field(label:&str)->Option<&'static str>{
    REASON_FIELDS.iter().find(|(l,_)|*l==label).map(|(_,f)|*f)
}

fn json_fits(v:&V)->bool{
    serde_json::to_string(v).map_or(false,|s|s.len()+2<=8192)
}

fn pack_bins(bins:&[V])->Vec<V>{
    let mut out=Vec::with_capacity(bins.len()*3);
    for b in bins{
        out.push(b["minutes"].clone());
        out.push(b["count"].clone());
        out.push(b["over"].clone());
    }
    out
}

fn fit_brief(data:&mut V){
    let mut rows:Vec<(String,Vec<V>)>=data["waitBuckets"].as_object()
        .map(|m|m.iter().filter_map(|(k,v)|Some((k.clone(),v.as_array()?.clone()))).collect())
        .unwrap_or_default();
    let mut triples=serde_json::Map::new();
    for (key,bins) in &mut rows{
        if bins.len()>64{
            let tail=bins.split_off(64);
            triples.insert(key.clone(),V::Array(pack_bins(&tail)));
        }
    }
    if let Some(wb)=data["waitBuckets"].as_object_mut(){
        for (key,bins) in &rows{
            wb.insert(key.clone(),V::Array(bins.clone()));
        }
    }
    if !triples.is_empty(){
        data["waitTriples"]=V::Object(triples.clone());
    }
    if json_fits(data){return}
    let mut packed=serde_json::Map::new();
    for (key,bins) in &rows{
        let mut all=pack_bins(bins);
        if let Some(existing)=triples.get(key).and_then(V::as_array){
            all.extend(existing.iter().cloned());
        }
        packed.insert(key.clone(),V::Array(all));
    }
    if let Some(obj)=data.as_object_mut(){
        obj.remove("waitBuckets");
        obj.insert("waitTriples".into(),V::Object(packed.clone()));
    }
    if json_fits(data){return}
    let max_len=packed.values().filter_map(V::as_array).map(|a|a.len()/3).max().unwrap_or(0);
    let mut low=63usize;
    let mut high=max_len;
    let apply_cap=|data:&mut V,cap:usize|{
        if let Some(wt)=data["waitTriples"].as_object_mut(){
            for (key,vals) in &packed{
                if let Some(arr)=vals.as_array(){
                    let take=(cap*3).min(arr.len());
                    wt.insert(key.clone(),V::Array(arr[..take].to_vec()));
                }
            }
        }
    };
    while high.saturating_sub(low)>1{
        let mid=(low+high)/2;
        apply_cap(data,mid);
        if json_fits(data){low=mid}else{high=mid}
    }
    if low<64{
        if let Some(obj)=data.as_object_mut(){obj.remove("waitTriples");}
    }else{
        apply_cap(data,low);
    }
}

fn summarize(mut work:Work,days:Option<V>)->V{
    work.wait.sort_by(|a,b|b.minutes.unwrap_or(-1).cmp(&a.minutes.unwrap_or(-1)));
    let mut reasons=serde_json::Map::new();
    for (_,field) in REASON_FIELDS{
        reasons.insert(format!("{field}Count"),json!(0));
    }
    let mut wait_times=serde_json::Map::new();
    let mut wait_buckets:HashMap<&'static str,Vec<(i64,u64,u64)>>=HashMap::new();
    let mut bucket_order:Vec<&'static str>=Vec::new();
    let mut wait_disabled=serde_json::Map::new();
    let mut times:HashMap<&'static str,Vec<i64>>=HashMap::new();
    let mut times_order:Vec<&'static str>=vec!["all"];
    times.insert("all",Vec::new());

    for row in &work.wait{
        let Some(field)=reason_field(row.label)else{continue};
        let key=format!("{field}Count");
        let n=reasons.get(&key).and_then(V::as_u64).unwrap_or(0)+1;
        reasons.insert(key,json!(n));
        if row.disabled{
            let dn=wait_disabled.get(field).and_then(V::as_u64).unwrap_or(0)+1;
            wait_disabled.insert(field.into(),json!(dn));
        }
        let (Some(minutes),Some(elapsed))=(row.minutes,row.elapsed)else{continue};
        times.get_mut("all").unwrap().push(elapsed);
        if !times.contains_key(field){
            times.insert(field,Vec::new());
            times_order.push(field);
        }
        times.get_mut(field).unwrap().push(elapsed);
        let entry=wait_times.entry(field).or_insert_with(||json!({"known":0,"longest":0}));
        let known=entry["known"].as_u64().unwrap_or(0)+1;
        let longest=entry["longest"].as_i64().unwrap_or(0).max(minutes);
        entry["known"]=json!(known);
        entry["longest"]=json!(longest);

        if !wait_buckets.contains_key(field){
            wait_buckets.insert(field,Vec::new());
            bucket_order.push(field);
        }
        let bins=wait_buckets.get_mut(field).unwrap();
        if bins.last().map(|b|b.0)!=Some(minutes){
            if bins.len()>=512{continue}
            bins.push((minutes,0,0));
        }
        let last=bins.last_mut().unwrap();
        last.1+=1;
        if elapsed%60_000!=0{last.2+=1}
    }

    let mut wb_map=serde_json::Map::new();
    for field in bucket_order{
        if let Some(bins)=wait_buckets.get(field){
            let arr=bins.iter().map(|(m,c,o)|json!({"minutes":m,"count":c,"over":o})).collect();
            wb_map.insert(field.into(),V::Array(arr));
        }
    }
    let items=json!({
        "wait":work.wait.iter().take(4).map(Item::to_public).collect::<Vec<_>>(),
        "reply":work.reply.iter().take(4).map(Item::to_public).collect::<Vec<_>>(),
        "review":work.review.iter().take(4).map(Item::to_public).collect::<Vec<_>>(),
        "busy":work.busy.iter().take(4).map(Item::to_public).collect::<Vec<_>>(),
    });
    let counts=json!({
        "wait":work.wait_count,
        "reply":work.reply_count,
        "review":work.review_count,
        "busy":work.busy_count,
    });
    let mut data=serde_json::Map::new();
    data.insert("version".into(),json!(1));
    data.insert("at".into(),json!(work.at));
    data.insert("counts".into(),counts);
    data.insert("items".into(),items);
    for (k,v) in reasons{data.insert(k,v);}
    data.insert("waitTimes".into(),V::Object(wait_times));
    data.insert("waitBuckets".into(),V::Object(wb_map));
    data.insert("waitDisabled".into(),V::Object(wait_disabled));
    if let Some(d)=days{data.insert("days".into(),d);}
    let mut data=V::Object(data);
    fit_brief(&mut data);

    if let Some(all)=times.get("all").filter(|v|!v.is_empty()){
        let _=all;
        let mut stats=serde_json::Map::new();
        for key in times_order{
            let Some(values)=times.get_mut(key)else{continue};
            values.sort_unstable();
            let n=values.len();
            let mid=n/2;
            let shortest=values[0]/1000;
            let longest=values[n-1]/1000;
            let median=(values[mid] as i128+values[n-1-mid] as i128)/2000;
            let sum:i128=values.iter().map(|&v|v as i128).sum();
            let mean=sum/(n as i128)/1000;
            stats.insert(key.into(),json!({
                "known":n,
                "shortest":shortest,
                "longest":longest,
                "median":median as i64,
                "mean":mean as i64,
            }));
        }
        let mut with_stats=data.clone();
        with_stats["waitStats"]=V::Object(stats.clone());
        if json_fits(&with_stats){
            data=with_stats;
        }else{
            for entry in stats.values_mut(){
                if let Some(obj)=entry.as_object_mut(){obj.remove("longest");}
            }
            let mut without_longest=data.clone();
            without_longest["waitStats"]=V::Object(stats);
            if json_fits(&without_longest){
                data=without_longest;
            }
        }
    }
    data
}

#[derive(Clone)]
struct Fetcher{
    client:Client,
    deadline:Instant,
    retried:Arc<Mutex<HashSet<&'static str>>>,
}

impl Fetcher{
    async fn send(&self,path:&str,limit_ms:u64)->std::result::Result<V,HudError>{
        let now=Instant::now();
        if now>=self.deadline{return Err(HudError{transient:true,message:"HUD deadline".into()})}
        let remaining=self.deadline.duration_since(now);
        let timeout=remaining.min(Duration::from_millis(limit_ms));
        self.client.get_hud(path,timeout).await
    }
    async fn primary(&self,path:&'static str,on_retry:Option<Arc<AtomicI64>>)->std::result::Result<V,HudError>{
        match self.send(path,3600).await{
            Ok(v)=>Ok(v),
            Err(e)=>{
                if !e.transient{return Err(e)}
                let mut r=self.retried.lock().await;
                if r.contains(path){return Err(e)}
                let remaining=self.deadline.saturating_duration_since(Instant::now());
                if remaining<Duration::from_millis(400){return Err(e)}
                r.insert(path);
                drop(r);
                tokio::time::sleep(Duration::from_millis(100)).await;
                if let Some(stamp)=on_retry{
                    let now=days::now_ms();
                    let _=stamp.fetch_max(now,Ordering::SeqCst);
                }
                self.send(path,1200).await
            }
        }
    }
    async fn secondary(&self,path:&str)->std::result::Result<V,HudError>{
        self.send(path,1800).await
    }
}

fn apply_wait(p:&V,at:i64,chat:&ChatRef,row:&mut Item){
    if p["available"]!=true||p["key"].as_str()!=Some(chat.id.as_str()){return}
    if p["enabled"]==false{row.disabled=true;}
    if p["enabled"]!=true{return}
    let Some(current_id)=p["currentId"].as_str().filter(|s|!s.is_empty())else{return};
    let Some(recent)=p["recent"].as_array()else{return};
    let mut matches=recent.iter().filter(|r|r["requestId"].as_str()==Some(current_id));
    let Some(r)=matches.next()else{return};
    if matches.next().is_some(){return}
    let status=r["status"].as_str().unwrap_or("");
    if r["channel"]!="structured"||!r["endedAt"].is_null()
        ||(status!="waiting"&&!(chat.label=="답변 필요"&&status=="approval"))
    {
        return;
    }
    let (Some(started),Some(waiting))=(safe_pos_i64(&r["startedAt"]),safe_pos_i64(&r["waitingSince"]))else{return};
    if started<=waiting&&waiting<=at{
        row.record_wait(at-waiting);
    }
}

async fn read_waits(fetcher:&Fetcher,work:&mut Work,chats:&Chats){
    let at=work.at;
    let mut first:Vec<&ChatRef>=Vec::new();
    first.extend(chats.question.iter().take(4));
    first.extend(chats.answer.iter().take(4));
    let results=join_all(first.iter().map(|c|{
        let path=format!("/api/chat-progress?sessionId={}",encode(&c.id));
        async move{fetcher.secondary(&path).await}
    })).await;
    let mut any_err=false;
    for (c,res) in first.iter().zip(results.iter()){
        match res{
            Ok(p)=>apply_wait(p,at,c,&mut work.wait[c.index]),
            Err(_)=>any_err=true,
        }
    }
    let elapsed=days::now_ms()-at;
    if first.len()==8||elapsed<0||elapsed>150||any_err{return}
    let mut extra:Vec<&ChatRef>=Vec::new();
    extra.extend(chats.question.iter().skip(4));
    extra.extend(chats.answer.iter().skip(4));
    extra.truncate(8-first.len());
    if extra.is_empty(){return}
    let extra_results=join_all(extra.iter().map(|c|{
        let path=format!("/api/chat-progress?sessionId={}",encode(&c.id));
        async move{fetcher.secondary(&path).await}
    })).await;
    for (c,res) in extra.iter().zip(extra_results.iter()){
        if let Ok(p)=res{apply_wait(p,at,c,&mut work.wait[c.index]);}
    }
}

fn apply_progress(p:&V,at:i64,term_session:Option<&str>,row:&mut Item){
    if p["enabled"]!=true||p["available"]==false{return}
    if let Some(sid)=term_session.filter(|s|!s.is_empty()){
        if p["key"].as_str()!=Some(sid){return}
    }
    let Some(current_id)=p["currentId"].as_str().filter(|s|!s.is_empty())else{return};
    let Some(recent)=p["recent"].as_array()else{return};
    let mut matches=recent.iter().filter(|r|r["requestId"].as_str()==Some(current_id));
    let Some(v)=matches.next()else{return};
    if matches.next().is_some(){return}
    if v["status"]!="running"||!v["endedAt"].is_null(){return}
    let Some(percent)=v["percent"].as_u64().filter(|&n|n<100)else{return};
    let Some(started)=safe_pos_i64(&v["startedAt"]).filter(|&s|s<=at)else{return};
    row.percent=Some(percent);
    row.started_at=Some(started);
}

pub(crate) async fn run(client:&Client)->Result<()>{
    let fetcher=Fetcher{
        client:client.clone(),
        deadline:Instant::now()+Duration::from_millis(6400),
        retried:Arc::new(Mutex::new(HashSet::new())),
    };
    let f_days=fetcher.clone();
    let pending_days=days::start(move|path,stamp|{
        let f=f_days.clone();
        async move{f.primary(path,Some(stamp)).await.ok()}
    });
    let overview=match fetcher.primary("/api/overview",None).await{
        Ok(v)=>v,
        Err(e)=>{
            if let Some(d)=pending_days.finish().await{
                let out=json!({
                    "version":1,
                    "at":days::now_ms(),
                    "liveUnavailable":true,
                    "counts":{},
                    "items":{},
                    "days":d,
                });
                println!("{out}");
                return Ok(());
            }
            return Err(e.message);
        }
    };
    let mut chats=Chats::default();
    let mut work=match collect(&overview,days::now_ms(),Some(&mut chats)){
        Ok(w)=>w,
        Err(msg)=>{
            if let Some(d)=pending_days.finish().await{
                let out=json!({
                    "version":1,
                    "at":days::now_ms(),
                    "liveUnavailable":true,
                    "counts":{},
                    "items":{},
                    "days":d,
                });
                println!("{out}");
                return Ok(());
            }
            return Err(msg);
        }
    };
    let busy_targets:Vec<(usize,String,Option<i64>,Option<String>)>=work.busy.iter().enumerate()
        .take(4)
        .filter_map(|(idx,row)|{
            let term_id=row.term.clone()?;
            let term=overview["terms"].as_array()?.iter().find(|t|term_id_str(&t["id"]).as_deref()==Some(term_id.as_str()));
            let started=term.and_then(|t|safe_pos_i64(&t["startedAt"]));
            let sid=term.and_then(|t|t["sessionId"].as_str().map(ToOwned::to_owned));
            Some((idx,term_id,started,sid))
        })
        .collect();
    let progress_fut=join_all(busy_targets.iter().map(|(_,term_id,started,_)|{
        let suffix=started.map(|s|format!("&startedAt={s}")).unwrap_or_default();
        let path=format!("/api/chat-progress?termId={term_id}{suffix}");
        let f=fetcher.clone();
        async move{f.secondary(&path).await.ok()}
    }));
    let waits_fut=read_waits(&fetcher,&mut work,&chats);
    let (_,progress_res)=tokio::join!(waits_fut,progress_fut);
    for ((idx,_,_,sid),res) in busy_targets.iter().zip(progress_res.iter()){
        if let Some(p)=res{
            apply_progress(p,work.at,sid.as_deref(),&mut work.busy[*idx]);
        }
    }
    let out=summarize(work,pending_days.finish().await);
    println!("{out}");
    Ok(())
}

#[cfg(test)]
mod tests{
    use super::*;

    #[test]
    fn unknown_with_live_turn_is_busy_until_input_or_exit(){
        let mut t=json!({"status":"unknown","appReady":false,"observedTurn":"busy",
            "stallReason":{"code":"aborted","label":"중단됨"}});
        assert!(matches!(current_state(&t),Some((Group::Busy,_))));
        t["needsInput"]=true.into();
        assert!(matches!(current_state(&t),Some((Group::Wait,_))));
        t["needsInput"]=false.into();
        t["observedTurn"]="done".into();
        assert!(current_state(&t).is_none());
        t["turnActive"]=true.into();
        assert!(matches!(current_state(&t),Some((Group::Busy,_))));
        t["exited"]=0.into();
        assert!(current_state(&t).is_none());
    }

    #[test]
    fn daily_uses_kst_boundary_and_counts_states(){
        let now=chrono::DateTime::parse_from_rfc3339("2026-12-30T01:00:00+09:00").unwrap().timestamp_millis();
        let just_before_midnight=chrono::DateTime::parse_from_rfc3339("2026-12-29T23:59:59+09:00").unwrap().timestamp_millis();
        let just_after_midnight=chrono::DateTime::parse_from_rfc3339("2026-12-30T00:00:00+09:00").unwrap().timestamp_millis();
        let work=json!({
            "local":true,
            "limited":true,
            "rows":[
                {"at":just_after_midnight,"state":"succeeded","result":true},
                {"at":just_after_midnight+1000,"state":"failed","result":false},
                {"at":just_after_midnight+2000,"state":"ok","check":"unknown"},
                {"at":just_before_midnight,"state":"skipped"},
                {"at":now+60_000,"state":"ok"}
            ]
        });
        let out=days::daily(&work,now).unwrap();
        assert_eq!(out["today"]["date"],"2026-12-30");
        assert_eq!(out["today"]["total"],3);
        assert_eq!(out["today"]["ok"],1);
        assert_eq!(out["today"]["issue"],2);
        assert_eq!(out["today"]["outputs"],1);
        assert_eq!(out["today"]["partial"],false);
        assert_eq!(out["yesterday"]["date"],"2026-12-29");
        assert_eq!(out["yesterday"]["total"],1);
        assert_eq!(out["yesterday"]["skipped"],1);
        assert_eq!(out["yesterday"]["partial"],true);
        assert!(days::daily(&json!({"local":false,"rows":[]}),now).is_none());
    }

    #[test]
    fn collect_enforces_priority_and_omits_private_fields(){
        let now=1_000_000i64;
        let snap=json!({
            "terms":[
                {"id":"1","exited":null,"queuedChatState":"not-sent","responseKind":"approval","prompt":"secret","cwd":"C:\\secret","attentionSince":now-125_000},
                {"id":"2","exited":null,"responseKind":"approval","needsInput":true,"attentionSince":now-60_000},
                {"id":"3","exited":null,"internalSession":true,"responseKind":"approval"},
                {"id":"4","exited":0,"responseKind":"approval"},
                {"id":"5","exited":null,"status":"busy"},
                {"id":"6","exited":null,"unreadDone":true}
            ],
            "attention":[
                {"kind":"structured","id":"q-1"},
                {"kind":"projects","id":"secret-project"},
                {"kind":"unknown-kind"}
            ],
            "activeApiChats":[
                {"sessionId":"q-1","status":"waiting"},
                {"sessionId":"a-1","status":"waiting"},
                {"sessionId":"w-1","status":"working"},
                {"sessionId":"int-1","status":"waiting","internalSession":true}
            ]
        });
        let mut chats=Chats::default();
        let work=collect(&snap,now,Some(&mut chats)).unwrap();
        let out=summarize(work,None);
        let text=serde_json::to_string(&out).unwrap();
        assert!(!text.contains("secret"));
        assert_eq!(out["counts"],json!({"wait":4,"reply":1,"review":2,"busy":2}));
        assert_eq!(out["deliveryCount"],1);
        assert_eq!(out["approvalCount"],1);
        assert_eq!(out["questionCount"],1);
        assert_eq!(out["answerCount"],1);
        assert_eq!(out["items"]["wait"][0]["label"],"전송 확인");
        assert_eq!(out["items"]["wait"][0]["minutes"],2);
        assert_eq!(out["waitStats"]["all"]["known"],2);
        assert_eq!(out["waitStats"]["all"]["shortest"],60);
        assert_eq!(out["waitStats"]["all"]["longest"],125);
        assert_eq!(chats.question.len(),1);
        assert_eq!(chats.answer.len(),1);
    }

    #[test]
    fn fit_brief_packs_triples_and_respects_8192_budget(){
        let now=10_000_000i64;
        let mut terms=Vec::new();
        for i in 0..80{
            terms.push(json!({"id":i.to_string(),"exited":null,"responseKind":"approval","attentionSince":now-(i as i64*60_000+1000)}));
        }
        let work=collect(&json!({"terms":terms,"attention":[],"activeApiChats":[]}),now,None).unwrap();
        let out=summarize(work,None);
        assert!(serde_json::to_string(&out).unwrap().len()+2<=8192);
        assert_eq!(out["waitBuckets"]["approval"].as_array().unwrap().len(),64);
        assert_eq!(out["waitTriples"]["approval"].as_array().unwrap().len(),16*3);
        assert_eq!(out["items"]["wait"].as_array().unwrap().len(),4);
    }

    #[test]
    fn fit_brief_drops_longest_or_triples_under_extreme_size(){
        let now=100_000_000i64;
        let mut terms=Vec::new();
        for i in 0..500{
            let kind=match i%4{0=>"approval",1=>"selection",_=>"input"};
            if kind=="input"{
                terms.push(json!({"id":i.to_string(),"exited":null,"needsInput":true,"attentionSince":now-(i as i64*60_000+500)}));
            }else{
                terms.push(json!({"id":i.to_string(),"exited":null,"responseKind":kind,"attentionSince":now-(i as i64*60_000+500)}));
            }
        }
        let work=collect(&json!({"terms":terms,"attention":[],"activeApiChats":[]}),now,None).unwrap();
        let out=summarize(work,None);
        assert!(serde_json::to_string(&out).unwrap().len()+2<=8192);
        assert!(out.get("waitBuckets").is_none());
    }

    #[test]
    fn apply_wait_and_progress_validate_uniqueness_and_bounds(){
        let at=10_000_000i64;
        let chat=ChatRef{id:"q-1".into(),index:0,label:"답변할 질문"};
        let mut row=Item::new("답변할 질문");
        let p=json!({
            "available":true,"enabled":true,"key":"q-1","currentId":"r1",
            "recent":[{"requestId":"r1","channel":"structured","status":"waiting","endedAt":null,"startedAt":at-200_000,"waitingSince":at-120_000}]
        });
        apply_wait(&p,at,&chat,&mut row);
        assert_eq!(row.minutes,Some(2));

        let mut prow=Item::new("진행 중");
        let prog=json!({
            "available":true,"enabled":true,"key":"sid-1","currentId":"r2",
            "recent":[{"requestId":"r2","status":"running","endedAt":null,"percent":42,"startedAt":at-5000}]
        });
        apply_progress(&prog,at,Some("sid-1"),&mut prow);
        assert_eq!(prow.percent,Some(42));
        assert_eq!(prow.started_at,Some(at-5000));

        let mut bad=Item::new("진행 중");
        apply_progress(&prog,at,Some("other-sid"),&mut bad);
        assert_eq!(bad.percent,None);
    }
}
