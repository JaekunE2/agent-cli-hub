# Hermes 적용 근거 · dev_rust

[원안](./MASTER_WORKPLAN.md) §4의 71건을 ID로 대조했다. 채택 14건과 변형 18건은 아래에 한 번씩 등장한다. 보류 23건과 제외 16건은 원안의 결정을 유지한다. 판정 기준은 Hub에 맞게 조정한 §4.2의 동작이다.

경로는 [Rust 서버](../../scripts/native-core/src/bin/hub-server/) 기준이다. 검사는 [scripts](../../scripts/) 또는 [hub/tests](../../hub/tests/)의 `.cjs` 파일이다. `structured` 뒤의 이름은 `CCD_TEST_STRUCTURED_PROVIDERS`에 하나씩 넣어 `node scripts/check-native-structured.cjs`로 실행한다.

| OMH | ID | 실행 경로와 관측 결과 | 검사 |
|---|---|---|---|
| 01 | V1 V3 | `projects/details/verification.rs`의 report가 실행 근거 3단계·실패 기원을 반환한다. 미검증 완료 표현에는 경고가 붙는다. | check-native-projects --behavior-only, project-evidence-browser |
| 01 | V2 | `verification/request.rs`가 검사 전후 `tree.rs`의 HEAD·파일·인덱스 지문을 비교한다. 변경되면 이전 결과는 무효다. | check-native-projects --snapshot-only |
| 02 | V4 | `projects/plan/collab/board/guard.rs`가 위임 전에 민감 경로와 경로 이탈을 검사한다. | check-native-projects --collab-only |
| 02 | V6 | `dashboard/home/support/preview/player/verify.rs`가 콘솔·네트워크·넘침을 visualQa에 남긴다. 정상과 의도한 오류를 구분했다. | check-native-preview |
| 02 | K3 | `projects/edit/run/review/integrate/apply.rs`에서 병합 직후 읽기 전용 finalReview를 기록한다. | check-native-relay-ui --memory-only --merge-only |
| 03 | R1 | `projects/edit/run/review/engine.rs`에서 HTTP 404·429, CLI 인증·할당량·요청 한도·모델 불가를 구분한다. 인증 실패 시 같은 CLI를 건너뛰고 허용한 후보만 시도한다. 400·금지·오래된 설정은 중단한다. `projects/provider/parse.rs`가 계획·검토·충돌 해결 응답을 분리한다. 0개 검사도 `checks: []`가 필수다. 모의 계정과 합성 CLI를 썼다. | provider-browser, project-review-settings-browser, review-fallback, review-fallback-verdict, review-fallback-guards |
| 03 | R2 | `local_llm/network/discovery.rs`의 모델별 한도를 `structured/provider.rs`가 프롬프트 예산과 num_ctx에 적용한다. | structured wire |
| 03 | R4 | `structured/provider/stream.rs`의 60초 감시와 빈 응답 처리를 확인했다. 일부 응답을 받은 뒤에는 재실행하지 않는다. | structured watchdog, guards |
| 03 | K5 | `structured/provider/wire.rs`가 후보별 reasoning_effort를 전송한다. `dashboard/home/integrity.rs`는 디스크와 기동 해시 차이를 재시작 대기로 표시한다. | structured wire, integrity-browser |
| 04 | R5 K1 | `structured/provider/repetition.rs`에서 3·5·8회 반복 감지, 계획 진행에 따른 권고 횟수와 간격을 확인했다. | structured guards |
| 04 | I1 K9 | `structured/provider/repetition/build.rs`가 실패한 빌드의 컴파일·링크·의존성·설정·기타 진단을 나누고, 같은 실행 내 중복은 한 번만 집계한다. 한 명령의 앞 256줄에서 최대 8개, 턴당 새 빌드 원인 64개를 다룬다. 원문 대신 유형과 상관키·횟수만 표시한다. 합성 명령 11건, 6개 그룹, 3·5·8회 알림, OFF→ON→OFF 및 두 언어를 확인했다. | structured guards, structured-failure-groups, omh_guard 단위 검사 |
| 05 | O6 | `projects/plan/collab/board`의 수정 예정 경로 비교와 버전 조건부 저장으로 중복 배정과 오래된 요청을 차단한다. 상하위 충돌은 첫 배정 뒤 추가 배정을 차단한다. | project-cas-browser |
| 06 | O7 | `structured/tools/code_mode.rs`의 로컬 읽기 4종만 허용한다. 32호출, 입력 96KiB·출력 24KiB 제한과 쓰기 거부를 확인했다. [GemLatch 연결 범위](./GEMLATCH_AUDIT.md) | structured codeMode |

[07~12의 근거와 검증 한계](./HERMES_EVIDENCE_07_12.md)
