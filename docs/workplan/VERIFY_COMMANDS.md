# dev_rust 검증 재현

이 문서의 셸은 Windows PowerShell이며 작업 폴더는 `dev_rust` 루트다. 새 계정, 키, 외부 서버는 필요 없다. Node 24, Playwright Chromium, Rust, Git, 7-Zip, NSIS와 이 PC의 기존 빌드 캐시를 사용했다. 변환 검사는 로컬 Filee가 필요하다.

## 개발본

```powershell
$env:CARGO_NET_OFFLINE = 'true'
$env:CCD_NATIVE_RELAY = '0'
$env:CCD_TEST_REGISTERED_APPCONTAINER = '0'
$env:HUB_NATIVE_DEV = '1'
& .\scripts\build-fast.ps1 -Target server -Jobs 4
& .\scripts\build-fast.ps1 -Target native -Jobs 4 -Test
node scripts/check-native-vault-offline.cjs
node scripts/check-sources.js
node scripts/check-code-health.cjs
git diff --check
```

오프라인 Vault 검사는 Rust 기본 실행에서 제외된 3건을 별도로 검사한다. 실행 조건이 부족하면 종료 코드 2로 건너뛴다.

## 화면과 기존 작업

```powershell
node hub/tests/native-fixture-stderr.cjs
node hub/tests/workplan-consistency.cjs
node docs/workplan/tests/tracker-browser.cjs
node hub/tests/ui-catalog/verify-responses.cjs
node hub/tests/check-workplan.cjs
node hub/tests/check-ui-regression.cjs
node scripts/check-native-wave1-k10-l3.cjs
node scripts/check-native-wave2-qa.cjs
node scripts/check-native-wave3-qa.cjs
node scripts/check-native-wave4-qa.cjs
node scripts/run-native-checks.cjs structured projects sessions
node scripts/run-native-checks.cjs launch binding chat-send approval
node scripts/run-native-checks.cjs session-agy session-isolation lifecycle-recovery
```

[화면별 조작 검사](./UI_ACTIONS.md)는 위키 편집·첨부와 다섯 테마의 주요 제어를 다룬다. `workplan-consistency.cjs`는 83개 항목과 Hermes의 선별·매핑·검증 기록 사이의 누락을 검사한다. 실제 제품의 통과 여부는 별도 실행으로 확인해야 한다.

`tracker-browser.cjs`는 1280px와 390px에서 검증 통과율과 평균 진행률, 단계별 필터, 사용자 판정과 초기화, 입력 중 포커스를 검사한다. `verify-responses.cjs`는 두 폭에서 파일 목록과 기억 저장소의 누락·잘못된 응답을 재현하고 정상 응답으로 복구한 뒤 내용을 대조한다.

[검사 목록](../../hub/tests/workplan-groups.cjs)의 W1~W7은 실행을 나누기 위한 분류다. `node hub/tests/check-workplan.cjs W1 W6`처럼 일부만 실행할 수 있다. 여러 단계가 공유하는 검사는 한 번만 실행한다. 각 검사는 임시 홈과 독립 서버에서 동작하며 종료 코드가 0이 아닌 경우 파일명과 위치만 표시한다. 원인을 더 확인할 때는 해당 파일을 같은 환경에서 별도로 실행한다. W0 빌드·하네스와 실환경 승인이 필요한 항목은 별도다.

기존 화면 검사 394개는 `node hub/tests/check-ui-regression.cjs`로 실행한다. 개별 묶음은 `chat`, `sessions`, `tools`, `display`로 나뉜다. 이 검사는 합성 데이터와 CPU 기반 Chromium을 사용한다. 실제 사용자 계정 연결, 문자 전송, 업무 예약 및 장치 설치는 수행하지 않는다.

네이티브 묶음의 변환 검사에는 로컬 Filee와 Open Jellykit 설치본이 필요하다. 합성 문서만 처리하며 파일 변환과 브라우저 편집기는 별도 검사한다. 개발본은 `hub/vendor/office/v2.json`과 해당 번들을 사용하고 설치 후보에서는 압축 해제한 파일만 허용한다.

[화면 비교와 실제 입력 절차](../../hub/tests/ui-catalog/README.md)에서는 같은 요소를 조건별로 선택하고, 각 브라우저 입력 직후의 관측값과 이전 오류를 CSV로 남긴다.

앱 순서 변경은 `node hub/tests/sidebar-app-drag.cjs`로 확인한다. 화면을 닫거나 스크롤하다가 포인터가 취소될 수 있어 버튼 클릭과 별도로 검사한다. 5개 테마의 390·1280px에서 취소·방해 입력 5종, 정상 놓기와 순서 재표시를 확인한다.

## 설치 후보

[설치·업데이트 검증과 추가 조건](./VERIFY_CANDIDATE.md)에서 빌드 입력, 설치 파일 및 ZIP, 영문·승인·복구 조건과 데이터 보존 검사 절차를 확인한다.
