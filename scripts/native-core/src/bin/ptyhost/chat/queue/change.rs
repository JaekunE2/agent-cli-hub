use super::*;
fn bump(row:&mut V){row["revision"]=json!(row["revision"].as_u64().unwrap_or(0).saturating_add(1))}
pub(in crate::chat) fn apply(host:&Host,t:&mut Term,b:&V,screen:&ready::Screen)->Reply{
    let rows=items(t);
    let Some(i)=rows.iter().position(|r|r["id"]==b["id"])else{return changed()};
    let item=&rows[i];
    let expected=if t.exited.is_some()||t.hibernate.is_some(){"not-sent"}else{"queued"};
    if !current(t,item)||item["revision"]!=b["revision"]||b["expectedState"]!=expected||b["startedAt"]!=t.started{
        return changed()
    }
    if item["state"]!="queued"||item["sending"]==true{return changed()}
    let action=b["action"].as_str().unwrap_or("");
    if matches!(action,"edit"|"up"|"down")&&!reason::editable(t,item){return changed()}
    match action{
        "skip"=>{
            let row=list_mut(t).remove(i);
            view::remember(t,&row,"skipped")
        }
        "send-now"=>{
            if scheduled::matches(t,item)&&(!screen.idle(t)||scheduled::expired(t,item)){return changed()}
            if screen.draft{return input::draft()}
            if screen.blocked{return fail("INPUT_BLOCKED","터미널의 확인 요청을 먼저 처리하세요.")}
            let mut row=item.clone();
            row["immediate"]=json!(true);
            if !input::submit(t,&row,screen){return fail("INPUT_FAILED","터미널이 입력을 받지 못했습니다.")}
            list_mut(t).remove(i);
            view::remember(t,&row,"confirmed");
            if t.agent()=="agy"&&screen.frame.as_ref().is_some_and(|f|f.empty_queue()){
                echo::after(host,t,&row,false)
            }
        }
        "edit"=>{
            let Some(text)=b["text"].as_str().filter(|s|!s.trim().is_empty()&&s.encode_utf16().count()<=100000&&
                !s.trim_start().starts_with('/')&&!s.chars().any(|c|c.is_control()&&!matches!(c,'\n'|'\r'|'\t')))else{return changed()};
            if rows.iter().enumerate().filter(|(j,_)|*j!=i)
                .map(|(_,r)|r["text"].as_str().map_or(0,str::len)).sum::<usize>()+text.len()>1_500_000{return changed()}
            let row=&mut list_mut(t)[i];
            row["text"]=json!(text);
            row["_prompt"]=b["_prompt"].clone();
            bump(row);
        }
        "up"|"down"=>{
            let j=if b["action"]=="up"{i.wrapping_sub(1)}else{i+1};
            let Some(other)=rows.get(j)else{return changed()};
            if !reason::editable(t,other)||other["id"]!=b["adjacent"]||other["revision"]!=b["neighborRevision"]{return changed()}
            let rows=list_mut(t);
            rows.swap(i,j);
            bump(&mut rows[i]);bump(&mut rows[j]);
        }
        _=>return changed(),
    }
    t.changed.send_replace(());
    view(t)
}
