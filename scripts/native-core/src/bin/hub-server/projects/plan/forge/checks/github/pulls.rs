use super::*;
pub(super) async fn find(s:&Site)->Fetch<Option<V>>{
    let path=format!("/commits/{}/pulls?per_page=100",s.head);
    let pulls=client::get(s,&path).await?;
    let matches=pulls.as_array().ok_or(BAD)?.iter().filter(|p|
        p["head"]["sha"]==s.head&&p["head"]["ref"]==s.branch&&
        text(&p["head"]["repo"]["full_name"]).eq_ignore_ascii_case(&s.repo)).collect::<Vec<_>>();
    let open=matches.iter().filter(|v|v["state"]=="open").collect::<Vec<_>>();
    let p=if open.len()==1{*open[0]}else if matches.len()==1{matches[0]}
        else if matches.is_empty(){return lookup::open(s).await}
        else{return Err("현재 브랜치의 PR을 하나로 특정할 수 없습니다.")};
    let mut r=lookup::reference(s,p)?;
    if !text(&p["html_url"]).eq_ignore_ascii_case(text(&r["url"])){return Err(BAD)}
    r["state"]=json!(if !p["merged_at"].is_null(){"MERGED"}else if p["state"]=="closed"{"CLOSED"}else{"OPEN"});
    if p["draft"]==true{r["review"]=json!("draft")}
    else if p["mergeable_state"]=="dirty"{r["review"]=json!("conflict")}
    else if r["state"]=="OPEN"{
        let path=format!("/pulls/{}/reviews",r["number"]);
        if let Ok(items)=client::all(s,&path,"id").await{
            let mut decisions=HashMap::new();
            for item in items.iter().filter(|v|v["commit_id"]==s.head){
                let Some(id)=number(&item["user"]["id"])else{continue};
                if matches!(text(&item["state"]),"APPROVED"|"CHANGES_REQUESTED"|"DISMISSED"){
                    decisions.insert(id,text(&item["state"]));
                }
            }
            if decisions.values().any(|&v|v=="CHANGES_REQUESTED"){r["review"]=json!("changes")}
            else if decisions.values().any(|&v|v=="APPROVED"){r["review"]=json!("approved")}
        }
    }
    Ok(Some(r))
}
