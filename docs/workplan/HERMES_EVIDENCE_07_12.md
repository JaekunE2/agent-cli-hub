# Hermes 적용 근거 07~12 · dev_rust

[01~06의 근거와 검사 실행 방법](./HERMES_EVIDENCE.md)

| OMH | ID | 실행 경로와 관측 결과 | 검사 |
|---|---|---|---|
| 07 | M1 | `structured/provider/report.rs` → `cache.rs`가 같은 대화·서버·모델에서 첫 요청의 시스템 지침·도구 변경을 구분한다. 캐시 적중률은 추정하지 않는다. | structured guards |
| 07 | M2 | `project_memory/recall/select.rs`와 `lookup/result/group.rs`가 항목 500자, 상세 전체 8,000자를 적용한다. | memory-lookup, memory-recall |
| 07 | M3 | `project_memory/recall/rank.rs`와 `decisions.rs`에서 기각 이유와 번복 이후의 최신 결정을 함께 회상한다. | memory-learning, memory-evidence |
| 07 | M4 | `recall/select.rs`와 `boundary.rs`가 자동 480·수동 1,800토큰을 제한한다. Codex 실측 80%에서 같은 세션의 완료 요약 ID만 최대 3개 보존하며 계측이 없으면 미제공으로 표시한다. | memory-budget, memory-boundary |
| 07 | M5 | `recall/skills.rs`와 `lookup/result.rs`에서 관련 활성 스킬을 자동 1개·수동 최대 5개 제안한다. 실행 권한은 바뀌지 않는다. | memory-capabilities |
| 08 | K2 | `structured/provider/readback.rs`의 2,000자 미리보기·24,000자 한도, 초과분 보관과 요청 범위 내 재열람을 확인했다. | provider-browser, structured guards |
| 09 | I3 | `structured/tools/changes/command/process/contained`에서 ACL 상속, 거부·중복 응답, 종료 미확인 시 보존을 확인했다. 사용자 승인 뒤 Windows 임시 AppContainer에서 읽기와 사본 쓰기, 원본 보존, 루프백 차단 및 프로필 해제까지 확인했다. | structured commands, sandbox-flag-browser, Rust resources |
| 09 | U2 | `structured/tools/changes/command/audit.rs`가 인용부호를 포함한 인자를 검사한다. 승인 대상·기한·취소와 일회성을 확인했다. | structured commands, mcp, isolation-browser |
| 09 | U3 | `git_review/write/backup/restore/atomic.rs`에서 단일 파일 복원과 선택 범위 되돌리기, 변경 충돌 시 차단을 확인했다. | git-backup, git-range, git-review-layout-browser |
| 09 | C3 | `snippets/catalog/check/local/ast.rs`가 JS·TS 구문을 분석한다. 위험 옵션, 민감 정보, 검증 실패의 복구를 점검했다. | check-native-vault-offline, vault-update-browser |
| 10 | L4 | `dashboard/system_extra/temporary.rs`와 `snapshot.rs`가 7일 이상 지난 지정 경로의 미리보기·확인과 파일 변경 재검사를 수행한다. 원격 실행은 403이다. | storage-safety-browser |
| 11 | U8 | `scripts/check-code-health.cjs`가 신규 파일 한도와 기존 대형 파일의 증가 여부를 판정한다. | check-code-health |
| 11 | K10 | 한글 조합 중 Enter 한 번, AGY 작업·대기 전환, 연결 복구와 재생을 확인했다. | terminal-ime-browser, terminal-agy-browser, terminal-reattach-browser |
| 11 | L3 | `hub/public/styles.css`의 좁은 헤더는 버전 응답 전후에 같은 약칭을 쓴다. 30초씩 3회 CLS 0, DOM과 포커스 유지. | check-native-wave1-k10-l3 |
| 12 | J3 | `hub/public/schedules-ui.js`와 `schedule_write/edit.rs`에서 프리셋·보류와 해제, 놓친 실행 3회의 1회 처리를 확인했다. | schedule-phase-browser, check-native-schedule-misfire |
| 12 | I4 | `dashboard/home/update/actions/recovery`가 적용·복구 커밋과 변경 범위를 검사한다. `scripts/check-distribution.cjs`가 설치 파일과 ZIP을 대조한다. | check-native-hub-update, update-branch-recovery, update-package-browser |

I3의 프로필 생성과 해제는 [Microsoft의 AppContainer 절차](https://learn.microsoft.com/en-us/windows/win32/secauthz/implementing-an-appcontainer)에 맞춰 구현했다. 등록 검사는 명시적으로 활성화할 때만 수행한다. [실행 방법](./VERIFY_CANDIDATE.md) [생성](https://learn.microsoft.com/en-us/windows/win32/api/userenv/nf-userenv-createappcontainerprofile) · [삭제](https://learn.microsoft.com/en-us/windows/win32/api/userenv/nf-userenv-deleteappcontainerprofile)
