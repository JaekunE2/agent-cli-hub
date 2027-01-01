# 설치 후보 검증과 재현

[개발본 검사](./VERIFY_COMMANDS.md) · [검증 범위](./VERIFY_LIMITS.md) · [전체 계획](./MASTER_WORKPLAN.md)

Windows PowerShell에서 `dev_rust` 루트를 사용한다. 빌드 전에 다른 세션과 충돌하지 않는지 확인한다.

```powershell
$env:CARGO_NET_OFFLINE = 'true'
$env:RUST_TEST_THREADS = '2'
$env:CCD_NATIVE_RELAY = '0'
$env:CCD_TEST_REGISTERED_APPCONTAINER = '0'
```

## 설치 후보

```powershell
$env:HUB_DESKTOP_TARGET = (Resolve-Path '..\..\desktop\target').Path
node scripts/native-cutover.cjs
node scripts/package-inputs.cjs
& .\scripts\package-desktop.ps1 -Candidate
```

위 명령은 배포 입력이 Git에 정상 등록된 경우다. 미등록 소스는 기본 검사가 거부한다. 이번 공유 작업 폴더에서는 원래 인덱스를 복사한 임시 인덱스에서 검토한 파일만 `git add -N`으로 등록했다. 실제 인덱스는 바꾸지 않았다. `dist/qa/reviewed-index-*.json`에 검토한 입력 경로와 지문을, `candidate-start-index-*.json`에 빌드 시작 시점의 소스 지문을 기록했다.

`-Candidate`는 별도 후보 폴더를 만든다. ZIP과 매니페스트는 [Windows 카탈로그 2](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.security/new-filecatalog?view=powershell-5.1)에 함께 넣는다. [Test-FileCatalog](https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.security/test-filecatalog?view=powershell-5.1)의 파일 일치와 발급자 서명 상태는 별도다. 정식 배포에서는 신뢰할 수 있는 서명 설정이 필요하다.

자체 빌드한 ZIP의 경로·파일 목록·해시를 검증해 별도 폴더에 푼 뒤, `$env:HUB_WORKPLAN_CANDIDATE`에 원래 후보 폴더를 지정하고 `node hub/tests/check-workplan.cjs --staged <압축을 푼 절대 경로>`로 확인한다. 원래 후보 폴더를 지정하면 설치본 업데이트 검사에서 실제 ZIP과 설치 파일을 비교한다. 생략하면 작은 테스트 파일을 쓴다. 이 화면 검사로 자동 설치나 전송이 발생하지 않는다.

`node hub/tests/installer-roundtrip.cjs <이전 후보 ID> <새 후보 ID>`는 두 개의 직접 빌드한 설치본과 배포 해시를 사용한다. 설치 경로는 `dist/qa/round-*` 아래의 별도 디렉터리다. 변경 파일을 연 채 설치가 거부되는지 확인하고, 해제 후 업데이트 → 이전 빌드 → 재업데이트를 검사한다. 각 단계에서 설정·그룹·대화·터미널 기록·프로젝트·예약 파일의 SHA-256을 대조한다.

기본 검사는 두 후보의 네이티브 서버가 달라야 한다. `--ui-only`를 두 ID 뒤에 붙이면 네이티브 서버가 같고 UI 파일과 무결성 목록이 변경되어야 한다. 두 방식 모두 변경된 파일 잠금과 사용자 데이터 보존을 확인한다. 11차에서 13차는 기본 검사로, 12차에서 13차는 `--ui-only`로 검증했다. 13차에서 14차는 Rust 서버와 `plugin-host.js`가 모두 달라 기본 검사를 적용했다. 변경 파일을 열어 둔 동안 종료 코드 13으로 설치가 거부됐다. 파일을 닫은 뒤 14차로 업데이트하고 13차로 복구한 후 14차를 재설치했다. 각 단계에서 사용자 데이터 6개의 해시가 일치했다.

14차에서 15차는 `--ui-only`로 검증했다. Rust 서버가 같고 `hub/public/schedules.css`, `integrity.json`, 런처가 바뀌었다. 변경 파일을 잠근 상태의 종료 코드는 13이었다. 잠금 해제 후 15차 설치, 14차 복구, 15차 재설치에서 모두 데이터 파일 6개를 보존했다. 다섯 검사 폴더에 새 ZIP을 각각 풀고 배포 파일 318개와 시작 검사 대상 310개의 해시를 비교했다. 서명 없이 만든 로컬 후보이므로 이 검사는 발급자를 인증하지 않는다.

## 승인한 Windows 격리 검사만 실행하기

이 검사는 매번 임시 Windows AppContainer 프로필을 만들고 종료 시 제거한다. 사용자의 승인이 있을 때만 프로필 등록을 켠다. 일반 검사에서는 등록하지 않는다. 실행 중인 Hub에 적용하지 않는다.

개발본은 `scripts/build-fast.ps1 -Target server`를 먼저 실행한다. ZIP은 파일과 해시를 검증해 별도 폴더에 푼 뒤 `HUB_STAGED_CHECK`에 그 폴더를 지정한다. 아래 환경 설정은 검사 프로세스에만 사용한다.

```powershell
$old = $env:CCD_TEST_REGISTERED_APPCONTAINER
try {
    $env:CCD_TEST_REGISTERED_APPCONTAINER = '1'
    node scripts/check-native-structured.cjs
    if ($LASTEXITCODE) { throw 'structured test failed' }
    node hub/tests/isolation-browser.cjs
    if ($LASTEXITCODE) { throw 'isolation UI test failed' }
} finally {
    $env:CCD_TEST_REGISTERED_APPCONTAINER = $old
}
```

개발본에서 명령만 좁혀 볼 때는 `HUB_NATIVE_DEV=1`과 `CCD_TEST_STRUCTURED_PROVIDERS=commands`를 사용한다. 검증한 ZIP은 `HUB_NATIVE_DEV=0`으로 검사한다. 명령 검사에서는 같은 루프백 서버로 일반 연결이 격리 실행 직전과 직후에 성공하고 격리 실행 중에는 단 한 번도 수신되지 않아야 한다. 입력이나 설정을 바꾼 뒤 이전 승인을 쓰는 시도도 실패해야 한다.

서버만 바뀐 경우 설치 검사 명령 뒤에 `--server-only`를 붙인다. Hub 파일의 지문이 이전과 일치하고 서버와 무결성 목록은 달라야 한다. 서버 파일을 잠가 설치 전 차단을 확인한 뒤 업데이트·복구·재업데이트 시 기존 6개 파일과 격리 설정을 대조한다.

## 추가 검사

배포 ZIP을 검증한 뒤에만 `$env:HUB_NATIVE_DEV='0'`과 `$env:HUB_STAGED_CHECK`를 압축 해제한 폴더의 절대 경로로 지정한다. 테스트용 홈에서 사용하는 검사만 골랐다. 각 옵션은 별도 프로세스에서 실행한다. 계획 목록 216개와 로컬 업데이트 1개, 다른 옵션이나 언어 조건 21개를 합쳐 238개다. 같은 검사에서 재시도한 횟수는 별도 조건으로 더하지 않는다.

| 파일 | 추가 조건 |
|---|---|
| `hub/tests/project-leader-browser.cjs` | `--approval`, `--cursor`, `--recovery`, `--linked` |
| `hub/tests/web-push-closed-browser.cjs` | `--relay` |
| `hub/tests/` 아래 영문 검사 | `ACH_LANG=en`으로 `memory-transcripts-browser`, `schedule-legacy-browser`, `schedule-legacy-edit`, `schedule-parity-browser`, `schedule-parity-recovery`, `schedule-parity-archive`, `workspace-parity-browser`, `structured-candidates-browser`, `structured-failure-groups`, `project-execution-native-browser`의 .cjs 파일 실행 |
| `scripts/check-native-launch.cjs` | `--binding-restart` 1회. `--project-only`와 함께 `--retry-only`, `--fresh-check`, `--tier-check`, `--api-only` 각각 실행 |
| `scripts/check-native-projects.cjs` | `--folders-only` |
| `scripts/check-native-hub-update.cjs` | 로컬 릴리스 응답, 업데이트 상태 및 복구 확인 |

## 회의록 검색 회귀 확인

동일한 설치 후보의 통화 플러그인과 프로젝트 기억 화면이 함께 로드되어야 한다. `hub/tests/memory-transcripts-browser.cjs`를 기본 언어와 `ACH_LANG=en`으로 각각 실행한다. 1280px와 390px에서 같은 시간의 발언을 구별해 3번째 줄이 강조되고, 원문을 열 때 통화 API 요청이 없는지 확인한다. `hub/tests/wiki-existing-transcripts.cjs`에서는 기존 통화 원문 버튼으로도 본문이 열리는지 확인한다. 두 검사 모두 합성 자료를 사용한다.

## Fast 작업 시작 충돌

`node hub/tests/project-launch-conflict.cjs`는 테스트 서버에서 프로젝트를 읽고 작업 시작 응답만 HTTP 409로 재현한다. 데스크톱 Enter와 모바일 터치에서 처리 중 버튼 비활성화, 충돌 안내, 목록 재조회와 재시도 가능 상태, 사용자 입력당 요청 한 번과 프로젝트 데이터 보존을 대조한다. 실제 Fast 모델 선택은 위의 `--project-only --tier-check`로 별도 확인한다.

## 설치 오류 코드

설치 검사에서 `/LOCALFROM` 재요청은 실행 파일 점유에 앞서 코드 10을 반환해야 한다. 파일을 사용하는 동안 일반 업데이트는 쓰기 전 코드 13으로 거부해야 한다. 잠금을 해제한 뒤 업데이트와 사용자 파일 보존을 확인한다. 실제 설치 경로에서 이 검사를 수행하지 않는다.
