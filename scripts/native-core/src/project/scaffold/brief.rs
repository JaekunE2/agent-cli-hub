use super::*;
pub fn render(b:&V,now:&str,parents:&[V])->String{
    let direction=val(&b["direction"]).trim();
    let venue=b["venue"].as_str().filter(|s|!s.is_empty()).unwrap_or("(지정 없음 — P2에서 조사해 결정)");
    let mut text=format!("# 연구 브리프 (사용자 초기 방향)\n\n_작성: {now}_\n\n## 방향\n{direction}\n");
    if !parents.is_empty(){
        text+=if b["kind"]=="derived"{
            "\n## 기반 연구 (파생 연구)\n이 프로젝트는 아래 연구의 결과를 바탕으로 한 **파생 연구**다. P1 전에 기반 연구의 FINAL·REPORT·FAILED·DECISIONS를 모두 읽고, FAILED.md의 접근은 반복하지 말 것. 기반 연구 폴더는 **읽기만** 하고 필요한 코드·데이터는 이 프로젝트로 복사해 출처를 적는다. 기반 연구와의 차별점을 IDEAS.md에 명시한다.\n"
        }else{
            "\n## 기반 연구들 (종합 논문)\n이 프로젝트는 아래 연구들의 결과(특히 음성·혼합 결과)를 **비교·분석하는 종합 논문**이다. 새 아이디어를 찾는 대신, 연구들에 공통된 실패 원인·전제·측정 문제·교훈을 찾아 하나의 논지로 묶는다. 수치는 각 연구의 results.json에서만 가져오고 출처(프로젝트·파일)를 표기하며, 새 실험은 교차 검증이나 공통 원인 확인에 필요한 최소한만 한다. 기반 연구 폴더는 **읽기만** 한다.\n"
        };
        for p in parents{
            let state=&p["state"];
            let base=Path::new(val(&p["dir"])).join("research");
            let files=["FINAL.md","REPORT.md","FAILED.md","DECISIONS.md","analysis","experiments","paper"]
                .iter().map(|f|base.join(f)).filter(|f|f.exists()).map(|f|format!("`{}`",f.display())).collect::<Vec<_>>().join(", ");
            let result=state["result"].as_str().unwrap_or("미판정");
            let summary=state["result_summary"].as_str().map(|s|format!(" — {s}")).unwrap_or_default();
            text+=&format!("- **{}** (`{}`, 결과: {result}{summary})\n  근거 파일: {files}\n",val(&state["project"]),val(&state["slug"]));
        }
    }
    text+&format!("\n## 목표 학회/저널 (선호)\n{venue}\n\n## 이후 사용자 추가 지시\n(INBOX.md에서 처리 후 중요한 것은 여기에 요약)\n")
}
