# ChatGPT Dots 관제 (Agent CLI Hub App)

Agent CLI Hub 안에서 ChatGPT Dots(`chatgpt-dot-cli[mcp]`)를 설치·연동·관제하는 공식 앱 패키지입니다.

## 주요 기능
- **설치 · MCP 연동 진행률**: `uv`, `chatgpt-dot-cli`, `chatgpt-dot-cli-mcp`, ChatGPT 계정 로그인, Claude Code / Codex / Antigravity MCP 등록 상태를 프로그레스 바로 확인 및 원클릭 자동 연결
- **자동 Dot 로드 & 빠른 실시간 대화**: 계정 선택 시 자동으로 Dot 대화가 열리며, 메시지 즉시 표시 및 빠른 답장 폴링 지원
- **Hub 세션 양방향 연동**: 입력창 `@` 멘션으로 열려 있는 Hub 세션을 참조해 Dot에 전달, Dot 답변 말풍선의 `세션으로 ↗` 버튼으로 Hub 세션에 바로 전달
- **클립(`📎`) 파일 첨부 & 플로팅 `Dot` 위젯**: 어느 화면에서나 드래그 가능한 플로팅 버튼(위치 자동 저장)으로 빠른 대화
- **상태 · 자동화(MCP) 좌/우 확장 패널**: 플로팅 창과 전체 화면에서 요금제 남은 사용 가능량(`% 남음`), 연결된 컴퓨터, 자동화 작업, 활성 스레드, 클라우드 환경을 채팅창을 가리지 않고 조회
- **어디서나 빠른 지시**: 세션 상단바 `● Dot` 드로어, 입력창 `/dot <내용>`, `Ctrl+K` 커맨드 팔레트, `ccd dot` CLI 지원

## CCD 앱스토어

앱스토어에서 **ChatGPT Dots 관제**를 설치하면 Hub에 내장된 Dots 화면을 열 수 있습니다. Dots CLI와 계정 연결은 앱 화면에서 관리합니다.
