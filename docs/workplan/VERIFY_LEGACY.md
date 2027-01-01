# 기존 브라우저 검사 43개와 Rust 전환 후의 대응

[기존 기능별 근거](./VERIFY_PARITY.md) · [설치 후보 검사](./VERIFY_CANDIDATE.md)

아래 이름은 `hub/tests/` 아래의 파일명에서 `-browser.cjs`를 뺀 것이다. 한 행에 관련 검사를 묶었다. 구형 JS 서버와 대역에 의존하는 왼쪽 43개는 원본을 실행하지 않았다. 오른쪽은 해당 동작을 확인하는 현행 검사다. 각 파일의 모든 단언이 일대일로 같다는 의미는 아니다.

| 이전 파일 | 현행 검사 | 확인 범위 |
|---|---|---|
| `agent-preview preview preview-context preview-lab preview-node` | `preview-parity-lab preview-parity-artifact` | 미리보기·이력·충돌. 외부 패키지 설치 제외 |
| `artifact-region-comments` | `preview-parity-artifact artifact-element` | 영역 댓글·요소 선택·오류와 초안 |
| `preview-text preview-visible` | `preview-parity-cards preview-many` | 터미널 프리뷰의 텍스트·가시성 |
| `candidate-refine candidate-steps chat-candidates` | `candidate-parity structured-candidates` | 후보별 단계·재요청·비교·적용 취소 |
| `converter converter-kit` | `converter-phase converter-roundtrip converter-kit-native` | 표본 변환·다시 열기·도구 목록 |
| `direct-rebind direct-remote remote-rows remote-stream` | `transport-parity remote-feed-during-read` | 직접 호출 재연결·행·증분 응답 |
| `subagent-transport` | `transport-parity` | 하위 기록 100개, 증분 반영, 세션 변경 시 409 |
| `quick-public` | `chat-quick-events quick-approval` | 로컬 이벤트·승인만 확인. 공개 터널 미실행 |
| `hud-phone` | `hud-parity-registered hud-actions` | 등록 앱 경로와 가상 제어. 실기기 제외 |
| `project-ai-choice project-options` | `project-model-native project-api-native project-parity` | 모델·Fast·단계별 설정 |
| `project-auto-wiki project-memory` | `project-parity project-memory-parity` | 프로젝트 위키·기억의 저장과 복구 |
| `project-handoff project-reply project-request` | `project-handoff-parity project-parity` | 수신·답장·재시도·전달 취소 |
| `projects project-task-edit project-improvement` | `project-parity project-history-parity project-status` | 작업 전환·편집·의존성 및 상태 |
| `project-targets project-run-history project-timeline` | `project-history-parity project-execution-native` | 실행 대상·실행 이력 |
| `project-outputs project-version-create project-versions` | `project-history-parity project-nongit` | 산출물·스냅샷·기준본 비교 |
| `schedule-recovery schedule-summary schedules` | `schedule-parity schedule-existing schedule-legacy` | 예약 보류·이관·복구와 표시 |
| `schedules-folders workspace-folders workspace-relay` | `workspace-parity schedule-parity` | 폴더 이동·예약·원격 경로 비공개 |
| `search-navigation` | `search-rust-navigation` | 검색 결과에서 원래 대화로 이동 |

`memory-boundary-browser.cjs`와 `usage-existing-fast-browser.cjs`는 각각 같은 이름에서 `-browser`를 뺀 진입점이 호출한다. `product-assets-browser.cjs`와 `openclaw-naver-browser.cjs`는 별도 오프라인 검사다.

`node hub/tests/workplan-consistency.cjs`는 현행 두 목록과 이 표를 합쳐 검사 파일을 빠뜨렸거나 중복 분류했는지 점검한다. 이 검사는 목록 정합성만 확인한다. 실제 실행 결과와 재시도 기록은 각각 `Rust-Checks.csv`와 `UI-Regressions.csv`에 있다.
