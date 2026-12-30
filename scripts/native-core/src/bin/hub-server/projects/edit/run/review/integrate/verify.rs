use super::*;
mod application;
pub(super) use application::run as application;
// A patch check never substitutes for a successful behavior or application test.
pub(super) fn required(t:&V)->bool{
    if !t["testTimes"].is_null()&&!t["testTimes"].is_object(){return false}
    ["before","integration"].iter().all(|k|{
        let row=&t["testTimes"][*k];
        row.is_null()||row["finishedAt"].is_number()&&(row["ran"]==false||row["ok"]==true)
    })
}
pub(super) fn diff(p:&V,b:&V,head:&str,tip:&str)->Output{
    let started=now();
    let dir=text(&p["cwd"]);
    git(dir,&["diff","--no-ext-diff","--no-textconv","--check",head,tip,"--"])
        .ok_or_else(||conflict("git diff --check 검사에 실패해 반영하지 않았습니다. 공백과 충돌 표시를 확인하세요."))?;
    let finished=now();
    let (_,data)=transaction::open().map_err(deny)?;
    let (i,_)=record::find(&data,b).map_err(deny)?;
    if data["projects"][i]!=*p{return Err(changed())}
    Ok(json!({"startedAt":started,"finishedAt":finished,"ran":true,"ok":true}))
}
#[cfg(test)]
#[test]
fn never_mask_an_incomplete_or_failed_test_with_a_diff(){
    assert!(required(&json!({})));
    for k in ["integration","before"]{
        for value in [json!({"startedAt":1,"ran":true}),json!({"startedAt":1,"finishedAt":2,"ran":true,"ok":false})]{
            let mut t=json!({"testTimes":{"integrationDiff":{"finishedAt":3,"ran":true,"ok":true}}});
            t["testTimes"][k]=value;
            assert!(!required(&t));
            t["testTimes"][k]=json!({"startedAt":1,"finishedAt":2,"ran":true,"ok":true});
            assert!(required(&t))
        }
    }
}
