use serde_json::Value;

const JOBS: &[&str] = &[
    "사용량 서비스 복구", "허브 요청", "직접 호출·협업", "API 대화", "계정 전환",
    "원격 요청", "프로젝트 준비", "자동 실행·검토", "위키 학습", "계획·버전 작업",
    "리더 설계", "릴레이 복구", "터미널 연결 확인", "터미널 전송", "상태 확인", "앱 작업",
];

pub(super) fn message(info: &Value) -> String {
    if info["safeToRestart"] != false {
        return "허브 또는 터미널 상태가 바뀌었습니다. 진행 중인 작업을 확인한 뒤 다시 시도하세요.".into();
    }
    let mut lines = vec!["작업이 끝나면 다시 시도하세요. 현재 세션은 유지됩니다.".to_string()];
    for item in info["blockers"].as_array().into_iter().flatten().take(5) {
        let label = item["label"].as_str().filter(|s| JOBS.contains(s)).unwrap_or("진행 중인 작업");
        if let Some(n) = item["count"].as_u64().filter(|n| *n > 0) {
            lines.push(format!("• {label} {n}건"));
        }
    }
    lines.join("\n")
}

#[test]
fn only_shows_known_job_names() {
    let text = message(&serde_json::json!({"safeToRestart":false,"error":"private",
        "blockers":[{"label":"API 대화","count":2},{"label":"private","count":1}]}));
    assert!(text.contains("API 대화 2건") && !text.contains("private"));
}
