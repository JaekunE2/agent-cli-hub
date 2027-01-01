# 기존 기능과 Rust 검사 대응

[작업계획](./MASTER_WORKPLAN.md) · [화면 동작](./UI_ACTIONS.md) · [실행 방법](./VERIFY_COMMANDS.md)

검사 진입점은 [workplan-groups.cjs](../../hub/tests/workplan-groups.cjs)에 있다. 아래 이름은 `hub/tests/` 기준이며 `.cjs`를 생략했다. 원래 검사 55개가 퇴역한 JS 모듈에 의존했다. 고유 동작은 Rust 환경으로 옮기고, 나머지는 어떤 차이가 남는지 나눴다.

목록을 확장했을 때 `*-browser.cjs` 파일은 601개다. 기존 화면 394개와 계획 검사 216개에 직접 들어간 브라우저 파일은 중복 5개를 제외해 554개다. 나머지 중 2개는 래퍼에서 호출하고 2개는 따로 점검했다. 나머지 43개는 원본 파일을 직접 실행하지 않았다. [구형 43개 파일의 대응표](./VERIFY_LEGACY.md)에서 현행 검사와 실기기 등 미실행 범위를 확인할 수 있다.

| 영역 | 현재 검사와 관측 내용 |
|---|---|
| 대화·진척도 8개 | `chat-progress` 기본·AGY·Quick·경합, `chat-events`, `chat-quick-events`, `answer-stream`, `structured-stream`의 브라우저 검사를 이관했다. 터미널 화면에서 42→77%, 두 회차 30→75→100%, 승인 대기, 이벤트 20건 병합, 선택과 초안 유지를 확인했다. Quick은 로컬 Rust 이벤트를 테스트 소켓으로 전달했다. |
| 프로젝트 16개 | `project-parity-browser`와 `project-history-parity-{browser,draft,targets}`에서 위키와 모델 선택, 편집·답장·의존성, 실행 대상, 스냅샷과 버전 격리를 확인했다. `project-parity-{cli,reply,requests}`와 `project-history-parity-api`는 수신 응답 유실, 실패·재시도, 다시 열기와 최신 영수증, 허용 필드만 저장하는지 검사한다. `project-handoff-parity-{api,browser}`와 `project-delivery-{phases,results}`는 전달·수신·취소와 승인 후 첫 실행의 선행 결과 전달을 검사한다. `project-{mobile-parity,memory-parity,nongit}-browser`는 모바일 하위 대화, 폴더별 초안·개별 삭제·복원과 비Git 변경 비교를 다룬다. |
| 후보 3개 | `candidate-parity-browser`와 `structured-candidates-browser`에서 세 동작 기록, 재수정 요청의 안전한 단계 요약, 조합·비교·적용 취소, 합성 Git 적용 및 중복 거부를 확인했다. 공급자는 로컬 합성 응답을 사용한다. |
| 미리보기·댓글 8개 | `preview-parity-{lab,artifact,cards}-browser`에서 기록·재생·이력 복귀, CSS 충돌 원본 보존, 영역별 댓글·실패 초안, 화면 진입과 이탈을 확인했다. `preview-many-browser`에서 합성 터미널 40개의 미리보기와 하단 항목 접근을 두 폭·다섯 테마로 확인했다. 실제 npm 설치와 실사용 세션 전송은 제외했다. |
| 직접 호출·원격 6개 | `transport-parity-browser`는 부가 응답·재연결·하위 대화·손상 복구와 로컬 WebSocket을 검사한다. 숨김·보관·타 세션과 원격 접근을 거부했다. 공개 터널 개통은 제외했다. |
| HUD·검색·위키 6개 | `hud-{actions,days,work}-browser`, `hud-parity-registered-browser`, `search-rust-navigation-browser`, `session-group-note-browser`에서 로컬 요약, 가상 제어, 검색 이동과 그룹 간 분리를 확인했다. 독립 휴대폰 앱의 음성·NPU·ADB와 실제 APK 설치는 제외했다. |
| 예약·폴더 6개 | `schedule-parity-{browser,recovery,archive}`, `workspace-parity-browser`에서 한영 편집·복구·보관·대화 이동·재연결과 원격 경로 비공개를 확인했다. 현재 Rust는 종료 확인만으로 대기열을 전송하지 않는다. 예약을 보류하면 해당 예약의 모든 대기 건이 취소된다. `schedule-legacy-{browser,edit,state,timer,event}`는 이관된 예약의 설정 필요 상태, 타이머·이벤트·보류 만료에 따른 실행 방지, 원격 정보 숨김과 편집을 확인한다. 기존 JS의 대체 계정 자동 전환과 실행 뒤 자동 검증은 비활성이다. |
| 변환 2개 | `converter-{phase,roundtrip,kit-native}-browser`, `converted-media-browser`에서 CSV·이미지·문서·ZIP·무음 오디오 변환 및 등록을 확인했다. Jellykit 12분류·845개 고유 도구의 목록, 검색과 즐겨찾기를 확인했다. 각 도구의 실제 변환은 표본 검사다. |

추가로 `remote-lazy-browser`와 `remote-toggle-browser`에서 첫 로드 실패 후 재시도, 탭 이동, WebP 한 번 받기 및 키보드를 확인했다. `product-assets-browser`와 `openclaw-naver-browser`는 별도 오프라인 검사다. 후자는 저장소의 과거 위젯과 모의 메일·CLI 연결을 사용하므로 현행 설치본의 실제 메일 연동을 증명하지 않는다.
