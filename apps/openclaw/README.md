# OpenClaw 개인 비서 연동 앱 (`apps/openclaw`)

Agent CLI Hub 위에서 [`openclaw/openclaw`](https://github.com/openclaw/openclaw)(또는 Hub에 등록된 Claude / Codex / Antigravity CLI)을 연동해 **개인 비서처럼 동작하도록 구성한 앱**입니다.

OpenClaw 코어 소스를 직접 저장소에 복제하지 않고, **Hub가 제공하는 비서 기능(A/B)** 과 **OpenClaw 게이트웨이 컨트롤러**를 연결해 사용합니다.

---

## 1. 어떤 봇(비서)인가요?

- **대화·컨텍스트 허브**: Hub의 활성/유휴 세션 대화를 끌어오거나 로컬 파일·산출물을 첨부해 작업을 이어받습니다.
- **개인화 메모리 (`hub/assistant-core.js`)**: 호칭, 응답 스타일, 기준 도시, 작업 규칙을 저장해 매 요청에 반영합니다. (비밀번호·토큰·카드번호 등 민감정보는 메모리 저장을 차단합니다.)
- **아침 요약 / 브리핑**: 오늘 날씨(Open-Meteo), Hub 캘린더·할 일(`todo.md` · Google Calendar · MS Calendar), Gmail / 네이버 메일 새 메일을 한 번에 요약합니다.
- **메일 · 문서 · 이미지 연동**:
  - **Gmail** (`hub/gmail.js`): 기존 `google-oauth-client.json`을 재사용해 OAuth 연결 후 메일 조회·초안·발송
  - **네이버 메일** (`hub/naver-mail.js`): 앱 비밀번호 기반 IMAP/SMTP (`data/secrets/naver-mail.json` 분리 보관)
  - **문서 생성** (`hub/assistant-core.js`): `.md`, `.html`, `.csv`, `.txt` 리포트 즉시 생성 및 첨부
  - **사전 승인 게이트**: 메일 발송·고위험 실행은 반드시 위젯 승인 카드를 거쳐 사용자 확인 후 실행됩니다.

---

## 2. 실행 및 설치 위치 정책

1. **기존 설치 우선 감지**: 시스템/경로에 `openclaw`가 이미 있으면 그대로 사용합니다.
2. **사용자 지정 설치 위치 (`OPENCLAW_DATA_DIR`)**: 앱 설치 또는 설정 화면에서 **OpenClaw 설치·데이터 폴더(`OPENCLAW_DATA_DIR`)**를 직접 지정할 수 있습니다.
   - 비워두면 기본 경로(`%LOCALAPPDATA%\ccd-openclaw`)에 Node `24.16+`와 `openclaw` 패키지·출력물을 설치합니다.
3. **Docker 격리 (선택)**: `OPENCLAW_EXEC_MODE=docker`로 설정할 때만 Docker Compose 모드로 실행합니다.

---

## 3. 사용 방법

### Hub UI (플로팅 위젯)
- 우측 하단 **OpenClaw 버튼**을 눌러 채팅, `☀ 브리핑`, `⚙ 고급`(CLI/모델 선택, 비서 메모리, Gmail/네이버 연결, 활성·유휴 세션 10개 단위 리스트, 파일 첨부, 메일 승인 발송, 문서 생성)을 사용할 수 있습니다.

### 세션 내부 CLI 호출
```powershell
node apps/openclaw/cli.js status
node apps/openclaw/cli.js run "오늘 일정과 메일을 요약해서 보고서 초안을 만들어줘"
node apps/openclaw/cli.js skills
```
