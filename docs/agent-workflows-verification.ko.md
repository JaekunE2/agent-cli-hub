# Hub 개발 기능 검증 기록

2026-12-12 · dev_side · Windows

## 확인 범위

테스트 파일은 `hub/tests` 기준입니다. 자동화 대상은 테스트용 저장소와 임시 서비스입니다. 브라우저 시나리오는 Chromium에서 실행했습니다.

| 기능 | 확인한 동작 | 검증 파일 |
|---|---|---|
| 세션 복구 | 생성 응답이 유실돼도 터미널 1개만 생성, 재시작 후 PID와 시작 시각 유지, 같은 전송 ID 중복 방지 | side-hub-restart.cjs |
| 독립 실행 환경 | 작업 폴더와 전용 포트, 기기별 Node 서버 및 데이터 폴더 분리 | preview-node-browser.cjs, preview-plan.test.js |
| 프로그램 검증 | 클릭과 입력 재생, PC와 모바일 크기별 기대 문구 확인 | preview-replay.test.js, side-hub-preview.cjs |
| 실행 오류 진단 | 늦게 도착한 HTTP 오류 감지, 단계별 요청 상태와 재현 초안 | preview-network.test.js, review-actions-browser.cjs |
| 페이지 편집 | 요소 다중 선택, HTML과 로컬 CSS 저장, 원본 변경 충돌 방지 | preview-multiselect.test.js, preview-node-browser.cjs |
| 일반 채팅 연동 | 일반 터미널과 API 채팅에서 구현 후보 생성과 검증 요청 | chat-candidates-browser.cjs, structured-candidates-browser.cjs |
| 이벤트 자동화 | 완료 이벤트 중복과 순환 호출 방지, 재시작 후 응답 식별, 대화 파일 반복 읽기 방지 | schedules.test.js, structured-chat.test.js |
| 코드 검토 | 줄 범위 코멘트를 채팅 초안에 추가, 일부 스테이지와 해제, 백업 후 선택 복구 | review-actions-browser.cjs, git-checkpoints.test.js |
| 후보 비교 | PC와 모바일 화면 전환, 기준 후보와 참고 후보 조합 및 재검증 | chat-candidates-browser.cjs, candidate-refine.test.js |
| GitHub와 GitLab | 공개 PR·MR과 CI 조회, 임시 병합 커밋 확인, 모의 서버에서 초안 생성과 의견별 카드 등록 | forge.test.js, forge-pipeline.test.js, forge-watch.test.js |
| 실시간 제어와 영상 | 검증 중 사용자 입력, 녹화 및 재시작 후 영상 기록 확인 | agent-preview-browser.cjs, side-hub-restart.cjs |

## 운영 전 확인

1. Hub 실행 계정에서 Playwright와 Chromium을 준비합니다. 테스트에는 별도 설치된 Playwright를 사용했습니다. [검증 환경과 실행 방법](agent-workflows.ko.md)을 참고하세요.
2. `hub`에서 `npm run test:restart`로 별도 포트와 임시 사용자 폴더를 사용하는 재시작 시나리오를 실행합니다. 운영 Hub와 실제 터미널은 대상에서 제외됩니다.
3. 운영 반영 시 PTY 호스트를 유지하고 Hub 서버만 새 코드로 시작합니다. 현재 열린 터미널의 PID와 시작 시각, 새 정적 파일의 HTTP 응답을 대조한 후 화면을 새로고침합니다.
4. Dots와 Pickle의 조회 성공은 양방향 전송 성공과 별개입니다. 수신 계정과 작업을 확인한 뒤 릴레이를 시작합니다. CHBook 외부 게시와 PR·MR 생성은 실제 서비스에 쓰지 않고 테스트했습니다.

모바일 검증은 Chromium의 화면 크기 에뮬레이션입니다. Node 앱은 현재 사용자 권한으로 실행되며 테스트 데이터 경로를 사용하도록 앱에서 지원해야 합니다. 실시간 제어와 녹화 검증은 브라우저 대상입니다.
