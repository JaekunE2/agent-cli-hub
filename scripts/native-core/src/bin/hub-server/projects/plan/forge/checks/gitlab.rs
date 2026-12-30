use super::*;
async fn merged(s:&Site,m:&V,r:&V,p:&V)->Fetch<bool>{
    if !oid(&p["sha"])||m["diff_refs"]["head_sha"]!=s.head||p["source"]!="merge_request_event"||
        p["ref"]!=format!("refs/merge-requests/{}/merge",r["number"])||
        number(&m["target_project_id"]).is_none()||p["project_id"]!=m["target_project_id"]||
        m["source_project_id"]!=m["target_project_id"]{return Ok(false)}
    let c=client::get(s,&format!("/repository/commits/{}",text(&p["sha"]))).await?;
    let parents=rows(&c["parent_ids"]);
    if c["id"]!=p["sha"]||parents.len()!=2||parents[1]!=s.head||parents[0]==s.head||!oid(&parents[0]){return Ok(false)}
    if parents[0]==m["diff_refs"]["start_sha"]{return Ok(true)}
    let name=m["target_branch"].as_str().filter(|s|!s.is_empty()).ok_or(BAD)?;
    let branch=client::get(s,&format!("/repository/branches/{}",site::escape(name))).await?;
    Ok(branch["commit"]["id"]==parents[0])
}
pub(super) async fn read(s:&Site,mut r:V)->Fetch<V>{
    let m=client::get(s,&format!("/merge_requests/{}",r["number"])).await?;
    let p=&m["head_pipeline"];
    let status=match text(&p["status"]){
        "success"=>"passed","failed"=>"failed",
        "running"|"pending"|"created"|"preparing"|"scheduled"|"waiting_for_resource"=>"pending",_=>"uncertain"
    };
    let state=if m["state"]!="opened"{
        r["state"]=json!(if m["state"]=="merged"{"MERGED"}else{"CLOSED"});
        "uncertain"
    }else if r["commit"]!=s.head||m["sha"]!=s.head{"different-commit"}
    else if !p.is_object(){"no-checks"}
    else if p["sha"]==s.head{status}
    else{match merged(s,&m,&r,p).await{
        Ok(true)=>{r["mergedResult"]=json!(true);status},Ok(false)=>"different-commit",Err(_)=>"uncertain"
    }};
    let review=if m["draft"]==true{"draft"}else{match text(&m["detailed_merge_status"]){
        "not_approved"=>"required","requested_changes"=>"changes","discussions_not_resolved"=>"discussion",
        "draft_status"=>"draft","mergeable"=>"mergeable","conflict"=>"conflict",_=>""
    }};
    if !review.is_empty(){r["review"]=json!(review)}
    let checks=if p.is_object(){json!([{"name":"GitLab CI","status":state}])}else{json!([])};
    Ok(json!({"state":state,"checks":checks,"pull":r}))
}
