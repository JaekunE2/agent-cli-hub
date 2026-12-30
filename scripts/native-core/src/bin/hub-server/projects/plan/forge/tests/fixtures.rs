use super::*;
pub(super) fn read(uri:Uri)->(StatusCode,[(&'static str,&'static str);1],Json<V>){
    let sha="a".repeat(40);
    let merge="b".repeat(40);
    let base="c".repeat(40);
    let pr=json!({"number":8,"state":"open","html_url":"https://github.com/org/repo/pull/8",
        "head":{"sha":sha,"ref":"feature","repo":{"full_name":"org/repo"}}});
    let mr=json!({"iid":8,"sha":sha,"state":"opened","source_branch":"feature","source_project_id":1,
        "target_project_id":1,"diff_refs":{"head_sha":sha,"start_sha":base},
        "head_pipeline":{"sha":merge,"status":"failed","source":"merge_request_event",
            "ref":"refs/merge-requests/8/merge","project_id":1}});
    let mut header=("x-next-page","");
    let mut code=StatusCode::OK;
    let r=match uri.path(){
        "/merge_requests"=>json!([mr]),
        "/merge_requests/8"=>mr,
        "/draft"=>pr,
        "/issues"=>json!([{"number":1,"iid":1},{"number":2,"iid":2,"pull_request":{}}]),
        "/pulls/8/reviews"=>json!([{"id":1,"user":{"id":1},"state":"APPROVED","commit_id":sha}]),
        "/repeat"=>{header=("x-next-page","2");json!([{"id":1}])},
        "/redirect"=>{code=StatusCode::FOUND;header=("location","/draft");V::Null},
        p if p.starts_with("/repository/commits/")=>json!({"id":merge,"parent_ids":[base,sha]}),
        p if p.ends_with("/pulls")=>json!([pr]),
        p if p.ends_with("/status")=>json!({"statuses":[{"context":"CI","state":"success"}]}),
        p if p.ends_with("/check-runs")=>json!({"check_runs":[{"name":"Test","conclusion":"failure"}]}),
        _=>{code=StatusCode::NOT_FOUND;V::Null}
    };
    (code,[header],Json(r))
}
