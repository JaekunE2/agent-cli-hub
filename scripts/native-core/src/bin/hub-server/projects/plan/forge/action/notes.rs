use super::*;
fn entry(v:&V,kind:&str,sha:&V,token:&str)->Option<V>{
    let body=v["body"].as_str()?.trim();
    if body.is_empty()||v["system"]==true||matches!(text(&v["state"]),"PENDING"|"DISMISSED"){return None}
    let n=number(&v["id"])?;
    let id=if matches!(kind,"review"|"discussion"){json!(format!("{kind}:{n}"))}else{json!(n)};
    let pos=&v["position"];
    let path=v["path"].as_str().or(pos["new_path"].as_str()).or(pos["old_path"].as_str()).unwrap_or("");
    let line=number(&v["line"]).or(number(&pos["new_line"])).or(number(&pos["old_line"]));
    let commit=v["commit_id"].as_str().or(pos["head_sha"].as_str());
    let stale=commit.is_some_and(|v|sha!=v);
    let ln=line.map(|v|v.to_string()).unwrap_or_default();
    let raw=[path,&ln,body].into_iter().filter(|v|!v.is_empty()).collect::<Vec<_>>().join(" ");
    let safe=if clean(&raw,token)!=raw{"[민감한 내용 생략]".into()}else{raw.chars().take(1500).collect::<String>()};
    Some(json!({"id":id,"kind":kind,"text":safe,"stale":stale}))
}
pub(super) async fn get(s:&Site,r:&V,token:&str)->Fetch<Vec<V>>{
    let n=number(&r["number"]).ok_or(BAD)?;
    let paths=if s.lab{vec![("note",format!("/merge_requests/{n}/notes?order_by=created_at&sort=asc"))]}
    else{vec![("inline",format!("/pulls/{n}/comments?sort=created&direction=asc")),
        ("review",format!("/pulls/{n}/reviews")),("discussion",format!("/issues/{n}/comments?sort=created&direction=asc"))]};
    let mut out=Vec::new();
    for (kind,url) in paths{
        let rows=client::all(s,&url,"id").await?;
        out.extend(rows.iter().filter_map(|v|entry(v,kind,&r["commit"],token)));
    }
    Ok(out)
}
#[test]
fn private_and_stale(){
    let v=json!({"id":2,"body":"sample private text","commit_id":"previous"});
    let q=entry(&v,"review",&json!("current"),"private").unwrap();
    assert_eq!(q["text"],"[민감한 내용 생략]");
    assert_eq!(q["id"],"review:2");
    assert_eq!(q["stale"],true);
}
