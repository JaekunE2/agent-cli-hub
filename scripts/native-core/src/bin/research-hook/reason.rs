use super::*;
pub fn message(r:&Path,s:&V,c:&V,review:&str,runtime:&Path)->String{
    let mut lines=vec!["[AUTOPILOT] 사용자 입력 없이 다음 작업을 계속하세요 (CLAUDE.md 운영 매뉴얼).".to_string()];
    let n=unread(r);
    if n>0{lines.push(format!("- research/INBOX.md에 읽지 않은 사용자 메시지 {n}건 → 먼저 처리하고 (unread)→(read)로 표시."))}
    lines.push(format!("- 현재 phase={} · next_action={}",strv(&s["phase"],"?"),strv(&s["next_action"],"(state.json에 기록 필요)")));
    lines.push("- 한 단계 수행 → JOURNAL.md 추가 + state.json(phase/next_action/updated_at) 갱신.".into());
    lines.push("- 사용자에게 묻지 말고 스스로 결정(DECISIONS.md)해 진행. 설치·테스트도 직접. 목표(state.config.goal) 게이트 통과 시 done, 진행 불가한 중대한 문제만 blocked.".into());
    lines.push("- 기다리는 것 외에 할 일이 없으면 status=\"waiting\"+wake_at 설정 후 턴 종료.".into());
    if s["phase"]=="P9_review"{
        let tool=|mode:&str|format!(r#"`"{}" {mode} .`"#,runtime.join("paper-review.exe").display());
        lines.push(format!("- P9 리뷰 루프 (CLAUDE.md P9): 수정 → PDF 컴파일 → 외부 리뷰 {} → reviews/gpt_response_rN.md에 R*/A* 항목별 판정 → 수정 … 판정이 \"{}\" 이상이 될 때까지 반복.",tool("review"),strv(&c["min_recommendation"],"weak accept")));
        lines.push(format!("- 그다음 타겟 학회 채택 논문 {}편(research/venue/accepted/*.pdf + venue/ACCEPTED.md)과 블라인드 비교 {} → 모든 실행에서 {}위 이내여야 done 가능. 미달이면 지적된 약점을 반영해 다시 리뷰부터.",c["benchmark_papers"].as_u64().unwrap_or(5),tool("benchmark"),c["benchmark_max_rank"].as_u64().unwrap_or(3)));
        lines.push(format!("- 현재: {review}"));
        lines.push("- ChatGPT 사용 불가(exit 2)면 status=\"waiting\"+wake_at 60분 뒤로 두고 재시도. 리뷰 없이 done 처리 금지.".into());
    }
    if s["pacing"]==true{lines.push("- ⚠ 절약 모드(사용량 85%+): 서브에이전트·워커 금지, 한 턴에 여러 일을 묶어 처리, GPU 실험 위주로 진행하고 결과 대기는 status=waiting(최소 20분)으로.".into())}
    json!({"decision":"block","reason":lines.join("\n")}).to_string()
}
