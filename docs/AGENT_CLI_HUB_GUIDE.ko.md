# Agent CLI Hub 화면 안내

Agent CLI Hub는 Windows PC의 Claude Code, Codex CLI, Antigravity CLI, Cursor Agent와 일반 셸을 한곳에서 관리하는 작업 공간입니다. 세션을 찾고 이어가는 일부터 프로젝트 작업, 산출물 검토, 반복 실행과 운영 상태 확인까지 이어집니다.

아래 **현재 UI** 6장은 2026년 11월 30일 작업본을 데모 데이터로 캡처했습니다. **기능별 갤러리**는 저장소의 한국어 README 캡처 모음입니다. 저장 시점에 따라 버튼 이름과 배치가 현재 UI와 다를 수 있습니다.

## 현재 UI

### 홈과 왼쪽 탐색

왼쪽에는 빠른 검색, 프로젝트, 작업 세션이 있습니다. 가운데 상단에는 열린 터미널, AI 남은 한도, 오늘 일정, GPU 사용률이 표시됩니다. 바로 아래에서 최근 대화·스케줄·앱으로 이동할 수 있습니다. 요약 카드로 상황을 파악하고, 필요한 항목을 열어 세부 내용을 봅니다.

![데스크톱 홈의 사이드바와 네 가지 상태 카드](images/ko/current/desktop-home.png)

파일 위치 `docs/images/ko/current/desktop-home.png`

### 데스크톱 세션

제목 오른쪽에는 상태, 작업 폴더, 계정·CLI가 있습니다. 그 아래의 아이콘은 왼쪽부터 **터미널 → 채팅 → 코드 → 연결된 창 → 산출물 → 코드 구조**입니다. 오른쪽에는 TUI/GUI 전환과 서브에이전트가 있습니다. 하단의 목차·대화 도구·실행 설정은 메시지 입력창 위에 있습니다.

![데스크톱 채팅의 세션 상태, 상단 보기 전환, 하단 입력 도구](images/ko/current/desktop-session.png)

파일 위치 `docs/images/ko/current/desktop-session.png`

### 모바일 세션과 실행 설정

세션 제목 아래에 **터미널 → 채팅 → 코드 → 산출물 → 더보기**가 한 줄로 배치됩니다. 연결된 창, 코드 구조, 계정 전환, 참조 폴더 같은 동작은 더보기에서 엽니다. 하단 **실행 설정**을 열면 계정과 모델이 각각 한 줄을 차지하고, 추론 성능과 적용 버튼이 그 아래에 있습니다. 적용 버튼은 세션 상태에 따라 표시됩니다.

<img src="images/ko/current/mobile-run-settings.png" width="390" alt="모바일 채팅에서 실행 설정을 펼쳐 계정, 모델, 추론 성능을 선택하는 화면">

파일 위치 `docs/images/ko/current/mobile-run-settings.png`

### 스케줄 · 앱 스토어 · 공통 자원

| Hub에서 여는 위치 | 화면에서 볼 부분 | 캡처 파일 |
|---|---|---|
| **스케줄 → 스케줄 만들기** | 위에서 실행 주기와 다음 실행을 미리 보고, 아래에서 일반 세션·프로젝트·앱을 대상으로 고릅니다. | [schedule-form.png](images/ko/current/schedule-form.png) |
| **Apps → 앱 스토어 → 앱 등록** | 상단에서 둘러보기·내 앱·앱 등록을 전환합니다. 등록 탭에서 저장소 주소를 입력하고 검사합니다. | [app-store.png](images/ko/current/app-store.png) |
| **설정 → 공통 자원** | 스킬·MCP 서버·하네스/규칙을 전환합니다. 스킬을 펼치면 설명, 적용할 CLI, 수정·삭제가 표시됩니다. | [shared-resources.png](images/ko/current/shared-resources.png) |

앱 스토어 **내 앱**에서 설치 버전, 실행 버전, 시작 상태와 로그를 확인할 수 있습니다. 실행 중인 로컬 웹 앱을 안전하게 업데이트하려면 패키지가 `start`와 `stop` 액션, 설치 버전을 반환하는 `healthPath`를 제공해야 합니다. Hub는 새 앱 검증에 실패하면 기존 앱을 복구합니다.

세 파일은 `docs/images/ko/current/`에 있습니다.

## 기능별 갤러리

각 이미지 링크를 누르면 원본 파일이 열립니다. 아래 파일은 모두 `docs/images/ko/`에 있습니다. 영문 캡처는 `docs/images/en/`에 같은 파일명으로 저장돼 있습니다.

### 시작과 대화

| Hub에서 여는 위치 | 화면에서 볼 부분 | 캡처 파일 |
|---|---|---|
| 홈 | 네 가지 요약 수치, 최근 대화, 앱과 스케줄 | [14-home-dashboard.png](images/ko/14-home-dashboard.png) |
| 홈 → 왼쪽 상단 Hub 로고 | 다크 테마에서 서비스 상태를 확인하는 팝오버 | [22-home-dark.png](images/ko/22-home-dark.png) |
| 홈 → 열린 터미널 → 전체 보기 | 실행 상태별 세션 목록과 터미널 미리보기 | [01-overview.png](images/ko/01-overview.png) |
| 상단 **새 터미널** | 실행할 CLI, 계정, 작업 폴더 선택 | [09-new-terminal.png](images/ko/09-new-terminal.png) |
| 세션 선택 → 터미널 아이콘 | CLI별 실제 터미널 화면 | [02-claude-terminal.png](images/ko/02-claude-terminal.png) · [03-codex-terminal.png](images/ko/03-codex-terminal.png) |
| **빠른 이동 · 검색** 또는 `Ctrl+K` | 검색 필터와 일치 문장, 결과에서 해당 대화로 이동 | [04-search.png](images/ko/04-search.png) · [05-codex-transcript.png](images/ko/05-codex-transcript.png) |

### 프로젝트와 결과 검토

| Hub에서 여는 위치 | 화면에서 볼 부분 | 캡처 파일 |
|---|---|---|
| 프로젝트 → **작업 설계** | 목표와 작업 목록, 작업별 에이전트 설정 | [15-project-design.png](images/ko/15-project-design.png) |
| 프로젝트 → **칸반 보드** | 상태별로 나뉜 작업 카드 | [16-project-board.png](images/ko/16-project-board.png) |
| 프로젝트 → **작업 흐름** | 어떤 작업을 먼저 끝내야 다음 작업을 시작할 수 있는지 보여 주는 연결선 | [17-project-flow.png](images/ko/17-project-flow.png) |
| 프로젝트 또는 세션 → **코드 구조** | 주요 모듈 요약, 모듈 관계도, 보고서 미리보기 | [18-floorplan-overview.png](images/ko/18-floorplan-overview.png) · [19-floorplan-map.png](images/ko/19-floorplan-map.png) · [20-floorplan-report.png](images/ko/20-floorplan-report.png) |
| 세션 → **산출물** → 파일 선택 | 파일 목록과 미리보기. 현재 UI에서는 지원 형식에서 결과 질문이나 영역 코멘트를 열 수 있습니다. | [12-outputs.png](images/ko/12-outputs.png) · [13-output-preview.png](images/ko/13-output-preview.png) |

### 일정과 운영

| Hub에서 여는 위치 | 화면에서 볼 부분 | 캡처 파일 |
|---|---|---|
| 사이드바 → **캘린더** | 월간 달력에서 날짜를 고르고 일정·할 일 확인 | [07-calendar.png](images/ko/07-calendar.png) |
| 설정 → **AI 사용량** | 계정별 한도와 상태 비교 | [21-system-usage.png](images/ko/21-system-usage.png) |
| 설정 → **GPU 대기열** | 대기 작업과 장치 상태 | [06-gpu-queue.png](images/ko/06-gpu-queue.png) |
| 설정 또는 사이드바 → **관제 세션** | 허브 운영과 환경 점검에 쓰는 세션 | [00-operator.png](images/ko/00-operator.png) |
| 사이드바 → **자율 연구** | 연구 단계, 진행 상황과 산출물. 연구 데이터와 기능 설정에 따라 메뉴가 표시됩니다. | [08-research.png](images/ko/08-research.png) |
| 사이드바 하단 → **다른 기기에서 열기** | 휴대폰 접속 안내와 모바일 터미널 예시 | [10-phone.png](images/ko/10-phone.png) · [11-phone-terminal.png](images/ko/11-phone-terminal.png) |

**GPU 대기열 → 최근 기록**에서 실행·결과 회수·임시 폴더 정리 상태를 확인합니다. 회수에 실패하면 같은 작업에서 **결과 회수 재시도**를 누르거나 제출한 PC에서 `ccd gpu fetch <작업 ID>`를 실행합니다. `--sync <폴더> --temporary-sync`로 전송한 원격 임시 사본은 회수 완료 후 정리하고 회수에 실패하면 24시간 보관합니다.

화면별 구성 요소와 검증 범위는 [전체 UI 점검표](UI_AUDIT_CHECKLIST.md)에서 볼 수 있습니다.

[한국어 전체 둘러보기 GIF](images/ko/tour.gif) · [영문 전체 둘러보기 GIF](images/en/tour.gif) · [한국어 README](../README.ko.md)
