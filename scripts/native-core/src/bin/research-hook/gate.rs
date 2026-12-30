use super::*;
#[path="../../rank.rs"] mod rank;
mod results;

pub fn evaluate(r:&Path,s:&mut V,c:&V,now:&str)->String{
    let (rounds,rec,bench,reasons,stalled)=results::check(r,c);
    let passed=reasons.is_empty();
    if s["status"]=="done"{
        s["review_gate"]=json!({"checked_at":now,"passed":passed,"rounds":rounds,
            "recommendation":rec,"bench":bench,"reasons":reasons});
        if passed{s["review_gate"]["passed_at"]=json!(now)}
        else if rounds>=c["max_review_rounds"].as_u64().unwrap_or(10){
            s["status"]=json!("blocked");
            s["blocked_reason"]=json!(format!("리뷰-수정 {rounds}라운드 후에도 종료 기준 미달 ({}) — 계속할지(라운드 한도 상향)·범위를 줄일지 사용자 판단 필요",reasons.join("; ")));
        }else{
            s["status"]=json!("running");
            s["phase"]=json!("P9_review");
            s["next_action"]=json!(format!("리뷰 루프 (종료 기준 미달): {}",reasons[0]));
            log(r,"stop: done refused by review gate");
        }
    }
    let status=if passed{"종료 기준 충족 → done 가능".into()}else{format!("남은 조건: {}",reasons.join("; "))};
    let score=if bench.is_null(){"없음".into()}else{format!("최저 {}위/{}편",bench["worst"],bench["of"])};
    let mut line=format!("리뷰 {rounds}/{}라운드 · 판정 {} · 비교 {score} · {status}",
        c["max_review_rounds"].as_u64().unwrap_or(10),strv(&rec,"없음"));
    if stalled{line+="\n- ⚠ 판정 정체 → P7로 돌아가 실험과 기여 범위를 점검하고 DECISIONS.md에 기록."}
    line
}
