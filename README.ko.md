# Agent CLI Hub (에이전트 CLI 관제)

**Windows PC에서 실행되는 모든 AI 코딩 에이전트를 웹 페이지 하나로 관제합니다.** Antigravity CLI(AGY), Claude Code, OpenAI Codex CLI, Cursor 에이전트, PowerShell/cmd 셸까지 한곳에 모아 실시간 화면 제어, 프로젝트 단위 AI 작업 설계, 코드 아키텍처 분석, GPU 대기열 공유, Tailscale 모바일 접속을 제공합니다.

[English](README.md) · **한국어**

## dev_rust 실행 구조

이 브랜치는 개발 중입니다. `start.bat`, `stop.bat`, `launch.vbs`, `tray.ps1`, `setup.ps1` 및 데스크톱 개발 실행은 이제 Rust 네이티브 바이너리(`ccd`, `hub-server`, `ptyhost`)를 사용합니다. `scripts/package-desktop.ps1`로 `dist/Agent-CLI-Hub-Setup.exe` 빌드 및 배포 무결성 검증이 통과했습니다(`HUB_SIGN_CERT`·`HUB_TIMESTAMP_URL` 미설정 시 미서명 테스트 빌드).

- **Rust**가 서버(`hub-server`), 터미널 프로세스(`ptyhost`), CLI(`ccd`)를 담당합니다.
- **브라우저 JS**가 채팅, 터미널 표시, 오피스 편집, 모바일 UI를 담당합니다. Node는 빌드·검사에 사용합니다. 패키지에는 허용 목록의 UI 파일, 터미널 등 외부 라이브러리 7개와 오피스 번들을 넣습니다.
- **WASM**은 선택 사항입니다. 대용량 diff나 로그를 실제 브라우저에서 측정하고, 연산이 병목일 때만 후보로 삼습니다. 초기 로딩과 데이터 복사 비용을 포함해 기존 JS보다 개선되는지 확인합니다. 이번 변경은 새 WASM 모듈을 추가하지 않습니다.

저장소 루트에서 `node scripts/native-cutover.cjs --counts`로 서버 전환 목록과 브라우저·빌드 파일 수를 구분해 확인합니다. 이 수치는 기능 동등성 검증 결과가 아닙니다.

### Windows 설치 및 병행 실행

1. `dist/Agent-CLI-Hub-Setup.exe`를 실행합니다. 신규 설치 완료 화면에서 **기존 Hub를 유지하고 병행 실행**을 선택하면 로컬 서버 17777과 PTY 17779를 사용합니다. 다시 열 때는 설치 폴더에서 `.\agent-cli-hub.exe --side`를 실행하세요.
2. 빈 설치본의 첫 실행에서 추가 이전 체크 상자를 선택하고 **데이터 가져오기**로 신뢰하는 기존 Hub 폴더를 선택한 뒤 **설치본 사용**을 누릅니다. 기본 이전은 프로젝트·작업, 그룹 구성, 즐겨찾기와 화면 설정만 옮깁니다.
3. 기존 설치를 업데이트하면 기존 데이터가 유지됩니다. 별도 빈 폴더로 설치와 추가 이전을 함께 진행하려면 PowerShell에서 아래 예시를 사용하세요. 원본은 백업한 hub 폴더의 절대 경로로 지정합니다. `/D`는 마지막 인수입니다. 무인 설치는 Windows 앱 등록과 바로가기를 변경하지 않습니다.

```powershell
$p = Start-Process .\dist\Agent-CLI-Hub-Setup.exe -ArgumentList '/S /LOCALFROM="D:\backup\hub" /D=D:\HubRust' -Wait -PassThru -WindowStyle Hidden
if ($p.ExitCode -ne 0) { throw "설치 또는 이전 실패 $($p.ExitCode)" }
& D:\HubRust\agent-cli-hub.exe --side
```

병행 모드는 로컬 검증용이며 예약 실행과 원격 접속을 활성화하지 않습니다. 기존 터미널 작업을 마친 후 기존 Hub와 PTY가 모두 종료되고 7777·7779가 비어 있을 때 병행 서버를 종료하고 일반 실행하세요. 모바일 접속은 새 설치본에서 다시 설정합니다. 이전 후 원본 변경 사항은 자동으로 동기화되지 않습니다.

### 운영 Hub와 함께 검증하기

1. 개발 빌드와 Playwright가 준비된 저장소 루트에서 `node scripts/preview-native-side.cjs`를 실행합니다. Rust 서버와 PTY가 별도 로컬 포트에서 실행되며 390px와 1280px 화면을 검사합니다.
2. 직접 보려면 `node scripts/preview-native-side.cjs --open`을 실행합니다. 별도 Chromium 창을 닫으면 임시 데이터가 삭제됩니다. 미리보기에서 실제 작업을 시작하지 마세요. 기존 Node 터미널은 운영 Hub에 그대로 남습니다.
3. 데이터 이전은 별도 작업입니다. 처음 실행하기 전 새 Hub 데이터 폴더에서 `& 'D:\경로\hub-import.exe' --local 'D:\백업\hub'`처럼 신뢰하는 로컬 백업의 절대 경로를 지정합니다. 개발 빌드의 실행 파일은 `dist/native-target/debug`에 있습니다.

`--local`은 기본 이전 항목에 그룹 메모·위키, `mobileWeb`, 예약 정의를 추가합니다. 활성 예약은 일시정지하며 실행 기록과 대기 작업, 인증 정보 파일, 다른 서버 설정은 가져오지 않습니다. 문서와 예약 본문은 그대로 옮기므로 내용을 확인한 뒤 예약을 재개하세요. 중단되면 같은 옵션과 원본으로 다시 실행하세요.

### 빌드 공간 관리

Rust 빌드는 `--target-dir dist/native-target`을 재사용합니다. 일상 개발 점검은 `scripts/build-fast.ps1 -CheckOnly -Target server -Health -Sources`처럼 수정 대상만 빠르게 실행할 수 있으며, `desktop`은 `HUB_DESKTOP_TARGET`(또는 메인 저장소 `desktop/target`)을 자동 재사용합니다.

수정 파일의 비대화 회귀(신규 2,000줄 초과·레거시 파일 증가)는 `node scripts/check-code-health.cjs`로 점검합니다.

`scripts/package-desktop.ps1`은 실행마다 생성한 작업 폴더에 TEMP·TMP를 지정하고 종료 시 정리합니다. 검증된 설치 파일은 `dist/Agent-CLI-Hub-Setup.exe`에 저장합니다. 기존 빌드 폴더와 컴파일 캐시는 삭제하지 않습니다. 강제 종료 시 작업 폴더가 남을 수 있습니다.

![둘러보기](docs/images/ko/tour.gif)

> 안내: 스크린샷은 가상의 데모 데이터(`demo-web-store`, `demo-user` 등)로 치환한 환경에서 촬영했으며, 상단 `tour.gif`에서 개편된 UI 전환 흐름을 바로 확인할 수 있습니다.

---

## 디자인 시스템 & 핵심 개편 사항 (`dev_side`)

- **Crisp Minimal UI (라이트 · 다크 모드)**: `Astryx` 컴포넌트 규격, `impeccable` 웹 품질/WCAG AA 대비 검사, Linear/SHIUI 스타일의 헤어라인 중심 레이아웃을 적용했습니다.
  - 사이드바(`--side-bg`) · 본문 캔버스(`--bg`) · 카드(`--panel`)의 3단 명도 분리와 1px 헤어라인 보더를 사용하고, 그림자는 팝오버·드로어·모달 등 실제 떠 있는 레이어에만 제한했습니다.
  - 홈과 코드 구조 상단의 4개 지표를 **하나의 연결형 4열 헤어라인 지표 바**로 묶고, 좌측 사이드바 중복 배지를 걷어내 `실행 중` 상태와 작업 폴더가 즉시 눈에 들어옵니다.
  - `24×24px` 이상 클릭 타겟 및 모바일(`390px` 등) 입력창 높이 보정으로 데스크톱·모바일 모두 쾌적하게 조작할 수 있습니다.
- **통합 `Hub Core` 아이콘 & 실시간 상태 팝오버**: 웹 좌상단 브랜드 마크, 브라우저 탭 실시간 파비콘(`icon.svg`), Windows 트레이 아이콘(`tray.ps1`)을 동일한 **Hub Core** 심볼로 통일했습니다. 좌상단 `Agent CLI Hub` 버튼을 누르면 **허브(:7777) · PTY 호스트 · 사용량 서버(:4777) · AGY 쿼터** 상태를 즉시 확인하고 클릭 한 번으로 사용량 서버를 켤 수 있습니다.
- **마지막 탭 기억 & 자동 UI 갱신**: 터미널/최근 대화의 `화면`, `화면 + 대화`, `대화 기록`, `산출물`, `코드 구조` 선택을 기억하며, 서버 업데이트 시 활성 터미널 입력을 끊지 않는 범위에서 `SERVER_BUILD_ID` 기반으로 새 UI를 자동 반영합니다.

| 홈 대시보드 (라이트) | 다크 모드 & 허브 상태 팝오버 |
|---|---|
| ![홈 대시보드](docs/images/ko/14-home-dashboard.png) | ![다크 모드 상태 팝오버](docs/images/ko/22-home-dark.png) |

---

## 주요 기능

### 🗂 Project 작업 설계 · 칸반 · 작업 흐름(DAG) · 서브 개발 · 토큰 합산

- **AI 기반 작업 분해 (`작업 설계`)**: 사이드바 **Project → ＋ 새 Project**에서 작업 폴더(원격/로컬 폴더 탐색기 또는 Windows 탐색기 선택), 목표·완료 기준, 기본 CLI 및 계정, **CLI별 모델·추론 강도(reasoning effort)**를 설정하면 `설계·기획 / 개발·구현 / 테스트·검증 / 배포·문서` 작업 카드를 자동 생성합니다. (AGY · Claude Code · Codex 지원, YOLO 자동 승인 기본값 지원)
- **칸반 보드 & 인터랙티브 작업 흐름 (`칸반 보드` / `작업 흐름`)**:
  - 카드를 `대기 → 진행 → 검토 → 완료`로 드래그 이동하거나 단계 배지를 전환할 수 있습니다.
  - **작업 흐름(DAG)**은 자동 계층 정렬(Sugiyama)과 **간선 단순화** 토글, 자유 드래그 배치(`localStorage` 저장), 확대/축소/화면 맞춤, 마우스 오버 시 선후행 체인 강조를 지원합니다.
- **하위 서브태스크 & 태스크 내장 서브 개발 채팅 (`서브 개발`)**: 상위 작업을 더 잘게 쪼개고, 우측 상세 드로어 안의 내장 채팅창에서 해당 태스크 맥락으로 바로 추가 개발을 지시할 수 있습니다.
- **멀티 CLI 누적 토큰 집계 (`hub/data/projects.json`)**: 태스크 실행 중 CLI를 바꿔도 토큰 사용량이 누적 보관되며, 모든 하위 서브태스크의 토큰이 최상위 부모 태스크 배지와 Project 토큰 상세 드로어로 자동 합산됩니다.
- **안전한 Project 삭제**: Project 삭제 시 연결된 CLI 터미널을 종료하고 확인된 원본 대화만 정리하며, 작업 폴더의 소스 파일은 그대로 유지됩니다.

| 작업 설계 | 칸반 보드 |
|---|---|
| ![작업 설계](docs/images/ko/15-project-design.png) | ![칸반 보드](docs/images/ko/16-project-board.png) |

![작업 흐름 DAG](docs/images/ko/17-project-flow.png)

### 스케줄

1. 사이드바의 **스케줄**에서 **스케줄 만들기**를 누릅니다. 허브 주소에 `?open=schedules`로도 열 수 있습니다. 프로젝트, 버전, 필요하면 작업을 선택하고 프롬프트와 참조 폴더를 입력합니다. 현재 실행기 목록에는 기본 계정의 Codex가 표시됩니다.
2. 1~10,080분 간격이나 5필드 Cron과 IANA 시간대를 지정합니다. 예를 들어 `0 9 * * 1-5`와 `Asia/Seoul`을 입력하면 평일 09:00입니다. 저장 전에 **다음 실행 미리보기**로 실행 시각을 확인합니다.
3. 동시 실행 정책을 선택합니다. `skip`은 실행 중이거나 대기 중인 작업이 있으면 새 실행을 건너뛰고, `queue`는 스케줄당 한 건을 대기시킵니다. `replace`는 기존 대기 건을 교체하고 실행 중인 건의 취소를 요청합니다. 예정 시각이 60초 넘게 지나면 누락 실행(Misfire)으로 처리합니다. `skip`은 누락 구간을 건너뛴 것으로 기록하고, `run_once`는 실행 예정 시각이 지난 건 중 가장 최근 건을 한 번 실행합니다. 제한 시간은 30~3,600초입니다.
4. 새 스케줄은 일시정지 상태로 저장됩니다. 목록에서 다음 실행 시각, 카운트다운, 최근 결과를 보고 **실행 이력**에서 예약·수동 실행의 상태, 시각, 제공된 출력·오류 요약을 확인합니다. 실행기를 사용할 수 있으면 **재개**로 다음 시각을 예약하고, 일시정지 상태에서도 **즉시 실행**을 누를 수 있습니다. **일시정지**는 대기 건을 취소합니다.

현재 허브는 `RUNNER_UNAVAILABLE`을 보고합니다. 로컬에서는 생성, 편집, 미리보기를 사용할 수 있으며, 재개·즉시 실행·자동 실행에는 실행기 연결이 필요합니다. 인증된 원격 접속에서는 민감한 항목을 제외한 목록과 이력을 볼 수 있습니다.

### 세션 폴더와 신뢰 설정

1. 세션이나 터미널의 폴더 배지를 눌러 **세션 폴더**를 엽니다. 배지에는 주 폴더 이름, 참조 폴더 수, 신뢰 상태가 표시됩니다. 허브가 실행 중인 PC에서는 상세 창에서 전체 경로, 확인된 감지 폴더, 폴더별 신뢰 상태를 볼 수 있습니다.
2. 편집할 수 있는 세션에서 **주 폴더**를 지정하고 **참조 추가**로 최대 16개의 참조 폴더를 더한 뒤 저장합니다. 데스크톱 앱에서 **폴더 선택**을 누르면 Windows 폴더 선택 창이 열립니다. 웹에서는 허브가 실행 중인 PC의 로컬 경로를 입력합니다.
3. **설정 → 신뢰 폴더**에서 폴더를 등록하고 **하위 폴더도 신뢰** 여부를 선택합니다. 같은 화면에서 범위를 바꾸거나 신뢰를 해제할 수 있습니다. 세션 상세 창의 **이 폴더 신뢰**는 선택한 경로만 승인합니다.
4. 저장한 폴더를 적용하려면 허브에서 세션을 새로 시작하거나 재개합니다. 관리 대상 세션은 미신뢰 폴더나 설정 변경 때문에 시작, 재개, 입력이 차단될 수 있습니다. 해당 폴더를 신뢰하고 새 실행에 설정을 적용한 뒤 계속합니다. 원격 접속에서는 폴더 요약을 볼 수 있습니다.

### 🗺 코드 구조 (Floorplan) — 인터랙티브 계층 맵 & 아키텍처 보고서

**Project · 터미널 · 외부 콘솔 · 최근 대화** 어디서나 **`코드 구조`** 탭으로 진입할 수 있으며, 상단 **폴더 선택** 버튼으로 임의 폴더의 구조도 즉시 분석할 수 있습니다.

- **핵심 요약 · 모듈 목록**: `.gitignore`를 준수하는 무의존성 정적 스캐너([`hub/workspace-floorplan.js`](hub/workspace-floorplan.js))가 파일당 512KB까지 분석해 참조 수·API 엔드포인트·호출 관계를 기준으로 **최핵심 허브 순위**를 산정하고, 파일 클릭 시 영향 범위(Blast Radius) 상세 드로어를 엽니다.
- **시스템 아키텍처 계층 맵 (`시스템 계층도`)**: 수십 개 파일의 선이 엉키지 않도록 계층별 핵심 허브만 선별해 `화면·UI → 서버·API → 코어 로직 → 데이터·저장`으로 배치합니다. 모듈을 클릭하거나 마우스를 올리면 **들어오는 호출(초록 점선)**과 **나가는 의존성(주황 실선)**만 선명하게 집중 표시하며, 검색·드래그 팬·줌/화면 맞춤을 지원합니다.
- **보안 · 구조 점검**: 시크릿/토큰 노출 의심, `.env`의 `.gitignore` 누락, 인증 가드 없는 API 라우트, 비대 모듈 등을 자동 점수화하고 클릭 한 번으로 Project 수정 작업 추가 또는 터미널 수정 지시를 보냅니다.
- **보고서 보기 & 산출물(`FLOORPLAN.md`) 저장**: 상단 **`보고서 보기`**에서 Mermaid 계층 다이어그램과 핵심 허브 Top 15 표가 포함된 마크다운 전문을 확인하고, **`산출물 저장`**으로 작업 폴더에 `FLOORPLAN.md`를 생성함과 동시에 해당 세션의 **산출물** 탭에 자동 등록할 수 있습니다. 코드가 아직 없는 빈 프로젝트는 태스크 기반 **설계 청사진(Blueprint)** 모드로 전환됩니다.

| 코드 구조 핵심 요약 · 모듈 목록 | 시스템 계층 맵 (Blast Radius) |
|---|---|
| ![코드 구조 요약](docs/images/ko/18-floorplan-overview.png) | ![시스템 계층 맵](docs/images/ko/19-floorplan-map.png) |

![코드 아키텍처 보고서 미리보기](docs/images/ko/20-floorplan-report.png)

### 🤖 Antigravity CLI (AGY) · Claude Code · Codex · Cursor · 셸 통합

- **AGY 대화 기록 & 한도 연동**: `~/.gemini/antigravity/brain`, `antigravity-cli/brain`, `antigravity-ide/brain`의 대화 기록을 읽고 대시보드에서 바로 이어하기(`화면 + 대화` 실시간 갱신)를 지원합니다. CLI별/등급별 5시간·주간 한도도 함께 추적합니다.
- **터미널 스마트 붙여넣기 (`Ctrl+V` / `Ctrl+Shift+V`)**: Windows 브라우저에서 터미널 화면에 포커스를 둔 채 **`Ctrl+V`로 텍스트를 바로 붙여넣을 수 있으며**, 클립보드에 **이미지**가 있을 때는 로컬 터미널에 raw `^V`(`0x16`)를 그대로 전달해 `agy`/`claude`/`codex`의 네이티브 TUI 이미지 붙여넣기가 막힘없이 동작합니다. 파일 경로 업로드 붙여넣기는 `Ctrl+Shift+V`, 드래그&드롭, 원격 접속 시 자동 작동합니다.
- **별도 PTY 호스트 & 중복 방지**: 모든 터미널은 `ptyhost.exe`에서 실행되어 허브 서버 재시작 시에도 유지되며, 재개·계정 전환·복구 시 동일 세션 터미널이 중복 열리지 않도록 관리합니다.

### SMART 진행률

일반 세션의 채팅 상단에서 **SMART**를 켜면 AI가 요청별 진행률을 보고합니다. 세션 목록에서 이름 위에 마우스를 올리면 진행률과 현재 작업을 볼 수 있습니다.

대화를 이어가는 CLI와 API에서는 첫 요청에 보고 규칙을 붙입니다. 진행률이 확인되면 다음 요청부터는 짧은 요청 번호만 붙입니다. 터미널에서 이 표식이 보일 수 있습니다. 대화가 요약되거나 모델이 바뀌거나 보고가 누락되면 다음 요청에 규칙을 다시 전달합니다. 기존 요청을 자동으로 재전송하지 않습니다.

독립 실행되는 직접 호출과 로컬 LLM·Gemini 요청은 매번 보고 규칙을 받습니다. **SMART**를 끄면 이후 새 요청에는 규칙과 표식을 모두 붙이지 않습니다.

### 🛰 관제 세션: 허브를 돌보는 에이전트
허브가 켜지면 **관제 세션**이 하나 자동으로 열려 사이드바 맨 위에 고정됩니다(기본 Claude Code, Codex 변경 가능). `operator/CLAUDE.md` · `AGENTS.md`에 따라 GPU·드라이버·디스크·네트워크·계정 상태를 **`operator/ENVIRONMENT.md`**에 기록하고, Idle 시간대에 정기 점검 공지(`ccd notices`)를 보냅니다. 사용자 작업을 임의로 종료하거나 계정을 자동 전환하지 않습니다.

![관제 세션](docs/images/ko/00-operator.png)

### 🖥 모든 화면 모아보기 & 분할 터미널
허브 터미널과 외부 콘솔 창(Python 사용 시)을 실시간 카드로 모아보고, 클릭 시 `화면`, `화면 + 대화`(크기 조절 가능 분할 뷰), `대화 기록`(하단 메신저형 입력창), `산출물`, `코드 구조` 탭을 오가며 작업합니다.

![모아보기](docs/images/ko/01-overview.png)

| Claude Code | Codex |
|---|---|
| ![Claude 터미널](docs/images/ko/02-claude-terminal.png) | ![Codex 터미널](docs/images/ko/03-codex-terminal.png) |

![새 터미널](docs/images/ko/09-new-terminal.png)

### 🔎 AGY · Claude Code · Codex 대화 전체 검색 (`Ctrl+K`)
`Ctrl+K`로 **AGY**, **Claude Code**(`~/.claude/projects`), **Codex**(`~/.codex/sessions`) 대화 기록과 현재 열린 화면 텍스트를 한꺼번에 검색하고 원래 폴더에서 바로 대화를 이어갈 수 있습니다.

| 검색 | Codex 대화 |
|---|---|
| ![검색](docs/images/ko/04-search.png) | ![Codex 대화](docs/images/ko/05-codex-transcript.png) |

### 📂 산출물: 세션 결과 자동 수집 및 미리보기
세션 대화에 등장한 영상·PDF·이미지·Markdown·CSV·샌드박스 HTML·LibreOffice 변환 문서를 날짜별로 모아 미리 봅니다. **＋ 산출물 지정** (`ccd artifact add`), `코드 구조` 보고서(`FLOORPLAN.md`) 자동 등록, ↗ 경로 멘션 전송을 지원합니다.

| 산출물 탭 | 미리보기 |
|---|---|
| ![산출물](docs/images/ko/12-outputs.png) | ![미리보기](docs/images/ko/13-output-preview.png) |

### 🎛 GPU 대기열 · 🔬 자율 연구 · 📅 캘린더 · 📊 AI 사용량
- **GPU 대기열**: `ccd gpu run --mem 12G --est 90m -- python train.py`로 순서 대기, `CUDA_VISIBLE_DEVICES` 할당, 짧은 작업 끼워넣기(backfill), 과열 보호, 외부 GPU 프로세스 감지(비강제 종료)를 제공합니다.
- **자율 연구 (선택)**: `research-harness/` 기반으로 아이디어 → 문헌 검증 → GPU 실험 → 논문 작성·리뷰 루프를 실행합니다.
- **캘린더**: `todo.md` 마감(`@due(...) #태그`), 허브 일정, Google 캘린더 · Teams 일정을 월간 그리드와 예정 목록으로 관리합니다.
- **AI 사용량 (4777)**: Claude 5시간·주간 한도, Codex(ChatGPT) 한도, **Antigravity 등급별 쿼터**, Cursor, OpenAI API 비용, Gemini 키를 표시하며 **⇄ 다른 계정으로** 수동 전환을 지원합니다.

![AI 사용량 대시보드](docs/images/ko/21-system-usage.png)

| GPU 대기열 | 캘린더 | 자율 연구 |
|---|---|---|
| ![GPU 대기열](docs/images/ko/06-gpu-queue.png) | ![캘린더](docs/images/ko/07-calendar.png) | ![자율 연구](docs/images/ko/08-research.png) |

### 📱 휴대폰 접속(Tailscale) · 💬 텔레그램 릴레이 · 🧰 `ccd` CLI
허브는 `127.0.0.1`과 Tailscale IP(`100.64.0.0/10`)에서만 응답합니다. 📱 QR 코드로 휴대폰에서 바로 접속할 수 있으며, 텔레그램 연동은 **[JaekunE2/claude-telegram-relay](https://github.com/JaekunE2/claude-telegram-relay)**를 참고하세요.

```bash
ccd ls                                   # 세션·창·터미널 목록
ccd new codex --cwd C:\work\api          # 터미널 열기 (claude | codex | agy | cursor | powershell | cmd)
ccd send t:4 "total.ts 테스트 작성해줘"     # 프롬프트 입력
ccd wait t:4                             # 턴 종료 대기 후 화면 출력
ccd search "flaky checkout" --agent codex
ccd log 019a2c41 --at 12                 # 검색 결과 주변 대화 보기
ccd gpu run --mem 8G --est 30m -- python eval.py
ccd notice "GPU 0은 18시까지 장기 학습용"     # 모든 세션에 공지
ccd gpt "이 diff 리뷰해줘" --file d.patch    # Codex CLI 2차 의견
ccd restart                              # 허브 서버 안전 재시작 (터미널 유지)
```

| 다른 기기에서 열기 | 휴대폰 화면 |
|---|---|
| ![휴대폰 연결](docs/images/ko/10-phone.png) | <img src="docs/images/ko/11-phone-terminal.png" width="300"> |

### 🌐 한국어 / English
좌하단 🌐 버튼이나 `hub/config.json`의 `"lang"` 설정으로 즉시 전환합니다.

---

## 필요한 것
- Windows 10 / 11
- Rust 툴체인 (소스 빌드 시 필요)
- [Node.js](https://nodejs.org) 20 이상 (브라우저 자산 번들링 및 검증 스크립트 실행용)
- 에이전트 CLI 하나 이상: [Claude Code](https://docs.claude.com/claude-code), [Codex CLI](https://github.com/openai/codex), Antigravity CLI(`agy`), Cursor `cursor-agent`
- 선택 사항: Python 3(외부 콘솔 창 제어), [Tailscale](https://tailscale.com)(휴대폰/원격 접속), NVIDIA GPU(`nvidia-smi`)

## 설치 및 실행

**Windows 소스 빌드**

새로 복제할 때만 첫 두 줄을 실행합니다. 기존 작업 폴더에서는 설치된 의존성을 재사용합니다. 공유 폴더에 연결된 `hub/node_modules`에서 `npm ci`를 실행하면 공유 의존성이 삭제될 수 있습니다.

```powershell
git clone --branch dev_rust https://github.com/JaekunE2/agent-cli-hub
cd agent-cli-hub
npm --prefix hub ci
npm --prefix hub run office:setup
node scripts/browser-vendor.cjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-fast.ps1 -Target native
.\start.bat
```

브라우저 의존성이나 Office 코드를 변경하면 `node scripts/browser-vendor.cjs`로 `hub/vendor`를 갱신합니다. 이후 실행은 `.\start.bat`만 필요합니다. 기본 포트 7777을 사용하는 다른 Hub가 있으면 아래 격리 검사를 사용합니다.

**검증 및 설치본 빌드**

저장소 루트에서 실행합니다. Windows 설치본 빌드와 압축 해제 검증에는 7-Zip이 필요합니다. 마지막 명령은 설치 파일에서 필요한 파일만 추출해 임의의 로컬 포트에서 첫 실행을 검사합니다.

```powershell
npm --prefix hub test
if (!$env:HUB_DESKTOP_TARGET) { $env:HUB_DESKTOP_TARGET = Join-Path $PWD 'desktop\target' }
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/package-desktop.ps1
node scripts/check-native-cold-start.cjs dist --installer
```

`hub` 폴더에서 `npm run check:sources`로 Git이 관리하는 제품 소스와 새 파일의 구문을 검사합니다. Git, Node.js, Python 3, PowerShell이 필요합니다. Playwright용 Chromium이 설치된 환경에서 `node tests/product-assets-browser.cjs`를 실행하면 CSS와 HTML 안의 스크립트·스타일도 검사합니다. `npm run test:apps`는 AI Relay와 Muse Dots의 테스트를 실행합니다. 두 앱의 잠금 파일에 맞는 의존성과 Chrome이 필요합니다.

[Hub CI](.github/workflows/ci.yml)는 `dev_side`와 `main`에 대한 푸시와 PR에서 소스, 허브, 앱, 데스크톱을 검사합니다. 기본 브랜치에서는 한국 시간 월요일 오전 5시 17분에도 실행되도록 설정했습니다. 데스크톱 검사는 저장소 루트에서 `cargo check --locked --manifest-path desktop/Cargo.toml --tests`로 재현할 수 있습니다.

`start.bat`은 스킬/안내 블록 설치 후 허브(`7777`), 사용량 서버(`4777`), Windows 시스템 트레이(`tray.ps1`)를 콘솔 창 없이 실행하고 브라우저를 엽니다. (이 PC에서는 토큰 없이 `http://127.0.0.1:7777` 접속 가능)
- 로그인 시 자동 시작: `powershell -ExecutionPolicy Bypass -File install-autostart.ps1` (해제: `uninstall-autostart.ps1`)
- 종료: `stop.bat` / 제거: `uninstall.ps1`

### 앱을 닫은 뒤에도 세션 알림 받기

1. 휴대폰에서 HTTPS로 Hub에 접속하세요. iPhone·iPad는 iOS 또는 iPadOS 16.4 이상에서 홈 화면에 추가한 앱을 여세요.
2. 사이드바 하단 **종 아이콘 → 푸시 알림** 또는 **⋯ → 세션 푸시 알림**을 여세요.
3. **알림 켜기**를 누르고 기기 권한을 허용하세요. **테스트 알림 보내기**를 눌러 실제 기기에서 수신을 확인하세요. 기기마다 따로 켜거나 끌 수 있습니다.

일반 CLI·API·로컬 LLM 대화에 답변이나 확인 요청이 오거나 작업이 실패·중단되면 알림이 표시됩니다. 알림을 누르면 해당 대화로 이동합니다. Hub PC와 서버는 켜져 있어야 하며, 브라우저 강제 중지·알림 차단·절전 설정에 따라 수신이 지연되거나 제한될 수 있습니다.

알림 제목에 세션명이, 본문에 에이전트와 작업 상태가 표시됩니다. 이름이 없으면 에이전트와 세션 번호 또는 짧은 식별자를 표시합니다. 첫 요청에서 자동으로 만든 이름도 잠금 화면에 보일 수 있으니 민감한 세션은 이름을 변경하세요.

Hub는 표시할 이름과 상태, 이동용 식별자를 암호화해 브라우저 푸시 서비스로 보냅니다. 대화 본문이나 Hub 인증 토큰을 별도로 첨부하지 않습니다. 자동 생성되는 서명 키와 구독 정보는 `hub/data/plugins/mobile-web/push.json`에 보관합니다. 이 파일은 공유하지 마세요. 다른 서버나 연결 주소로 옮기면 해당 기기에서 다시 설정하세요.

## 설정: `hub\config.json` (선택, 예시는 `hub\config.example.json`)

`webhooks` 설정을 채우면 Hub 화면이 닫혀 있어도 터미널 완료·승인 대기·실패, 직접 호출 완료·실패, GPU 오류를 받을 수 있습니다. `slack`, `dooray`, `discord`에는 해당 서비스의 수신 URL을, `telegram`에는 Bot API의 `sendMessage` URL을 넣고 `telegramChatId`를 지정하세요. `hubUrl`에는 휴대폰이 접속하는 Hub 주소를 넣으면 알림에서 세션을 열 수 있습니다. 알림에는 이벤트 종류와 이동 링크만 포함됩니다. 실제 URL과 봇 토큰은 비공개 `config.json`에 보관하세요.
| 키 | 의미 |
|---|---|
| `lang` | `"ko"` 또는 `"en"` (기본: Windows 표시 언어) |
| `operator` | `{ "enabled": false }`: 관제 세션 끄기 · `"agent": "codex"`: Codex로 실행 · `"checkEveryMin": 0`: 정기 점검 끄기 |
| `remote` | `"off"`: Tailscale 주소로 접속 받지 않기 |
| `consoles` | `false`: 다른 콘솔 창 숨기기 (Python 불필요) |
| `codex`, `cursorAgent`, `python` | PATH에 없을 때 실행 파일 경로 직접 지정 |
| `calendar` | `todo`, `events`, `googleAccount`, `timeZone` |
| `usageUrl`, `usageDir` | 사용량 대시보드 주소와 계정 파일 위치 |

## 보안
- 토큰이 있으면 이 PC의 터미널을 제어할 수 있으므로 `hub\.token`, `hub\url.txt`, QR 주소를 외부에 공유하지 마세요.
- `127.0.0.1`과 Tailscale(`100.64.0.0/10`)에서만 응답하며 외부 Origin 요청을 차단합니다(DNS rebinding 방지).
- 사용량 계정 토큰은 로컬 `ai-usage\accounts.json`(git-ignored)에만 저장되며, 계정 전환은 사용자가 누를 때만 실행됩니다.

## 폴더 구성
```text
scripts/native-core/ Rust 서버(hub-server), PTY 호스트(ptyhost), CLI(ccd), 사용량 서버, 연구 바이너리
desktop/             Tauri Windows 데스크톱 런처 및 트레이 연동
hub/                 웹 UI, 브라우저 자산, 플러그인, 다국어, 오피스 번들, 구 JS 참조 테스트
ai-usage/            AI 사용량 대시보드 웹 자산 (ai-usage.exe, 4777)
operator/            관제 세션 운영 매뉴얼과 ENVIRONMENT.md
research-harness/    자율 연구 훅, 프로젝트 템플릿, 도구
skills/              agent-cli-hub 스킬 + 연구/리뷰 스킬
guidance/            ~/.claude/CLAUDE.md 및 ~/.codex/AGENTS.md에 추가되는 안내 블록
.claude/             impeccable 웹 디자인 리뷰 · 안티패턴 진단 스킬
tray.ps1             Windows 시스템 트레이 모니터 (Hub Core 상태 아이콘)
```

## 라이선스
MIT
