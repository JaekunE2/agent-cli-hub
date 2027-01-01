# Agent CLI Hub

**Windows에서 Codex CLI, Claude Code, Cursor Agent, Antigravity CLI와 셸을 한곳에서 관리합니다.** 작업별 담당 에이전트와 대기 사유를 칸반에서 확인하고, 결과를 검토한 뒤 다음 세션에 필요한 기록만 전달할 수 있습니다.

[Windows x64 설치 파일](https://github.com/JaekunE2/agent-cli-hub/releases/download/v1.1.0/Agent-CLI-Hub-Setup.exe) · [1.1.0 릴리스 노트와 SHA-256](https://github.com/JaekunE2/agent-cli-hub/releases/tag/v1.1.0) · [English](README.md)

![칸반에서 Codex와 Claude Code가 두 작업을 병렬로 처리하고, 검토와 병합을 기다리는 카드가 표시된 예시](docs/images/v1.1.0/board-ko.png)

## 설치하고 첫 세션 열기

Windows 10 또는 11과 WebView2 런타임이 필요합니다. 사용할 에이전트 CLI는 별도로 설치하고 로그인하세요. PowerShell이나 명령 프롬프트만으로도 시작할 수 있습니다.

1. [릴리스 페이지](https://github.com/JaekunE2/agent-cli-hub/releases/tag/v1.1.0)에서 `Agent-CLI-Hub-Setup.exe`와 `SHA256SUMS.txt`를 받습니다.
2. 다운로드 폴더에서 아래 명령을 실행해 설치 파일의 SHA-256을 목록과 대조합니다. 이번 Windows 빌드는 **발급자 서명이 없습니다.** 값이 다르면 실행하지 마세요.
3. 설치 파일을 실행하고 **Agent CLI Hub**를 엽니다.
4. 왼쪽 **작업 세션** 옆의 **＋**를 누르고 에이전트와 작업 폴더를 고릅니다. 첫 작업으로 프로젝트의 실행 방법을 정리해 달라고 요청해 보세요.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\Agent-CLI-Hub-Setup.exe
```

**이미 설치했다면** 작업을 저장하고 설치 폴더의 `hub` 데이터를 백업하세요. 같은 폴더에 덮어쓸 때는 세션을 마치고 트레이에서 Hub를 완전히 종료한 뒤 설치합니다. 창을 닫으면 트레이에 남습니다. 업데이트 화면의 **수동 설치 대기**는 다운로드한 파일을 확인했다는 뜻입니다. 업데이트를 마치려면 직접 설치 파일을 실행하세요.

새로 설치할 때 **기존 Hub를 유지하고 병행 실행**을 선택하면 기본 포트 `7777`·`7779`와 별개로 `17777`·`17779`를 사용합니다. 별도 설치 폴더에서 `.\agent-cli-hub.exe --side`로 다시 열 수 있습니다. 두 설치본의 데이터는 자동 동기화되지 않습니다. [기존 설치본에서 누락 파일 가져오기](docs/local-build.md#이전-설치본에서-누락-파일-추가)

## 작업을 이어가는 방법

| 하고 싶은 일 | 시작 위치 |
| --- | --- |
| 지난 대화의 답변 찾기 | **Ctrl+K**로 전체 대화를 검색하거나 **대화 도구 → 최근 작업 요약**을 엽니다. |
| 여러 에이전트에 일 나누기 | **프로젝트 → 작업 설계**에서 선행 작업을 정합니다. **칸반 보드**의 **동시 실행 한도**를 조정하고 카드에서 대기 사유를 확인합니다. |
| 변경 검토하기 | 작업 카드와 **산출물**에서 결과를 열고 **Git 현황**에서 관련 파일을 확인합니다. |
| 다음 세션에 결정 사항 전달하기 | 메시지의 **프로젝트 기억 저장 및 이어받기**를 선택합니다. 자동 저장은 **설정 → 기본 설정 → 프로젝트 기억 저장소**에서 관리합니다. |
| 마감과 예약 확인하기 | **일정**에서 날짜를 선택합니다. 이전 설치에서 가져온 예약은 내용을 검토한 뒤 필요한 것만 다시 켜세요. |
| 창을 작게 두고 상태 보기 | Windows 트레이에서 **미니 허브 · 메모**를 엽니다. |

예를 들어 자동 완성과 검색 결과 캐시를 서로 다른 에이전트에 맡긴다면 동시 실행 한도를 `2`로 설정하세요. 같은 파일을 고쳐야 하는 작업에는 선행 조건을 지정하면 순서를 분명히 할 수 있습니다. [세션과 작업 폴더 관리](docs/session-workspaces.ko.md)

## 위키와 프로젝트 기억

**그룹 위키**는 그룹 메뉴에서, **프로젝트 위키**는 프로젝트의 더보기에서 엽니다. 편집 중 `/` 또는 **＋ 삽입**으로 표, 체크리스트, 목차와 문서 링크를 추가하세요. 이전 내용을 복구하려면 **버전 기록**에서 원하는 버전을 편집기로 불러와 저장합니다. JSON 내보내기에는 첨부 파일의 링크만 들어가므로 원본은 별도로 보관하세요.

![그룹 위키에서 공개 준비 문서의 목차, 체크리스트, 담당별 검토표와 관련 문서 링크를 함께 확인하는 화면](docs/images/v1.1.0/wiki-ko.png)

**프로젝트 기억**은 작업 폴더를 기준으로 저장됩니다. 같은 폴더에 접근하는 Hub 사용자가 읽을 수 있습니다. **대화 도구 → 공용 LLM 위키**는 여러 작업에서 함께 참고할 문서에 사용하세요. 자동 참조나 요약을 켜면 선택한 AI에 문서 일부나 대화 내용이 전달될 수 있습니다. 키와 암호는 기록하지 마세요.

## 설치 폴더에서 CLI 사용하기

```powershell
.\runtime\ccd.exe ls
.\runtime\ccd.exe search "릴리스 체크리스트"
.\runtime\ccd.exe gpu
```

명령을 실행하면 순서대로 세션 목록, 대화 검색 결과, GPU 대기열을 볼 수 있습니다. [예약 작업과 연결 점검](docs/agent-workflows.ko.md)

## 휴대폰과 알림

[휴대폰 접속 안내](docs/MOBILE_APP.md)에 따라 신뢰하는 기기에서만 연결하세요. 허브 접속 권한으로 PC에서 명령을 실행할 수 있으므로 연결 주소와 QR 코드를 공유하지 마세요. 원격 접속이 필요 없으면 `hub/config.json`의 `remote` 값을 `"off"`로 설정할 수 있습니다.

HTTPS로 연결한 뒤 사이드바의 **세션 푸시 알림**에서 기기별로 알림을 켜세요. 잠금 화면에 세션 이름이 보일 수 있습니다. 알림을 받으려면 Hub PC와 서버를 켜 두세요.

## 소스에서 실행하기

Rust가 서버, 터미널 호스트와 CLI를 담당하고 Tauri가 데스크톱 창을 제공합니다. 브라우저 화면은 JavaScript로 렌더링합니다. 일반 설치판은 Node.js 없이 실행됩니다.

개발용으로 Git, Rust MSVC 도구 체인, Visual Studio C++ 빌드 도구와 Node.js 24.4 이상을 준비하세요. 설치판과 소스 실행판은 같은 기본 포트를 쓰므로 한 번에 하나만 여세요. 의존성은 새로 복제한 폴더에 설치하세요. 다른 작업 폴더와 `node_modules`를 공유하는 경우 `npm ci`를 실행하면 기존 의존성이 삭제될 수 있습니다.

```powershell
git clone --branch v1.1.0 https://github.com/JaekunE2/agent-cli-hub.git
Set-Location agent-cli-hub
npm ci --prefix hub
npm run office:setup --prefix hub
node scripts/browser-vendor.cjs
.\scripts\build-fast.ps1 -Target native
.\start.bat
```

[1.1.0 변경 사항](docs/releases/v1.1.0.ko.md) · [로컬 빌드와 복구](docs/local-build.md) · [화면별 검사](docs/workplan/UI_ACTIONS.md) · [검증 범위와 한계](docs/workplan/VERIFY_LIMITS.md) · [MIT 라이선스](LICENSE)
