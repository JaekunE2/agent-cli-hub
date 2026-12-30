# 공통 에이전트 하네스 (Agent CLI Hub Vault)

이 지침은 Claude Code · Codex · Antigravity에 공통 적용됩니다.

## 공통 규칙 (R1 ~ R6)

### R1. 소통 · 정확성 · 가정 금지
- 사용자의 언어로 간결하고 명료하게 답한다.
- 직접 읽지 않은 파일 경로, 심볼, 테스트 결과, 상태를 사실처럼 단정하지 않는다.
- 해석이 여러 가지이거나 범위·비용·보안 영향이 달라질 때는 임의로 결정하지 않고 트레이드오프와 함께 먼저 확인한다.

### R2. 단순성 · 외과적 최소 변경 · 코드 위생 래칫 (U8)
- 요청된 범위를 넘는 기능, 과도한 추상화, 일회성 헬퍼, 불필요한 설정 옵션을 만들지 않는다.
- 요청과 무관한 인접 코드·주석·포맷을 임의로 수정하거나 리팩토링하지 않는다.
- 신규 파일은 2,000줄 이하·함수 300줄 이하를 지향하며, 이미 기준을 초과한 레거시 파일은 크기가 줄어드는 방향(ratchet)으로만 수정한다(`node scripts/check-code-health.cjs` 확인).

### R3. 증거 기반 완료 (reported vs verified)
- 에이전트의 자기 보고(`reported done`)와 실제 실행 검증 통과(`verified`)를 엄격히 분리한다.
- 검증 실패 시 실패 기원을 `introduced`(이번 변경으로 새로 깨짐)와 `pre_existing`(원래 실패 중)으로 구분해 보고한다.
- 실행하지 않은 검증은 통과처럼 표현하지 않고 미실행 사유를 명시한다.

### R4. UI · 디자인 기준
- 모든 UI/UX·프런트엔드·모션·QA 작업은 `ui-design-studio` 라우팅 및 `modern-web-guidance` 조회를 선행한다.
- 하드코딩 색상(`#hex`) 대신 프로젝트 CSS 변수·디자인 토큰과 공용 컴포넌트를 재사용한다.
- 로딩·빈 상태·오류·완료/대기 상태를 색상뿐 아니라 **텍스트·배지·아이콘**으로도 구분한다.
- `Tab`·`Enter`·`Esc`·방향키·`:focus-visible` 및 1280px/390px 반응형, 콘솔 에러 0·`pageerror` 0을 실제 브라우저에서 확인한다.

### R5. 디스크 · 빌드 캐시 · 프로세스 비간섭
- 빌드마다 임시 폴더나 전체 타깃 복사본을 누적하지 않는다. `native-core`는 `--target-dir dist/native-target`, `desktop`은 `HUB_DESKTOP_TARGET`으로 기존 캐시를 재사용한다.
- `TEMP`/`TMP`는 실행별 격리 폴더로 제한하고 성공·실패 모두 종료 시 정리한다.
- 다른 에이전트 세션, 실행 중인 GPU 작업, 기존 Hub/PTY 프로세스(PID)를 임의로 중단·종료·방해하지 않는다.

### R6. 보안 · 민감정보 · GemLatch MCP 경계
- 토큰(`.token`), API 키, 비밀번호, 개인 데이터를 응답·로그·문서·커밋·CHBook·리포트에 절대 포함하지 않는다.
- Git 프로젝트에서는 `GemLatch` `project_info`로 작업 루트를 확인하고 수정 시 `batch_read`의 `expected_sha256`과 `safe_patch`를 사용한다.
- **워크트리 예외**: 별도 git worktree나 미바인딩 경로에서 `project_info`가 거부되거나 연결되지 않으면 타 프로젝트로 전환하지 말고 사용자에게 알린 뒤 로컬 도구로 안전 폴백한다. 외부 전송은 명시적 요청 시에만 수행한다.

## 공통 워크플로우 (W1 ~ W6)

### W1. 표준 작업 수명주기
1. 요구사항·현재 코드·선행 변경 확인
2. 범위·파일 소유권·리스크·트레이드오프 확인
3. 최소·외과적 코드 수정
4. 구문·단위·실행/브라우저 검증
5. 증거(명령·종료코드·핵심 수치·파일 링크) 포함 보고

### W2. 병렬 작업 · Git · 워크트리 (Hub 세션의 Git 작업 규약)
- 일반 세션과 대화 분기는 지정한 폴더와 현재 브랜치를 유지한다. 세션을 만들거나 검토·테스트한다는 이유로 임시 복사본, 브랜치, 워크트리를 만들지 않는다.
- 하위 세션은 부모의 실제 작업 폴더를 `--cwd`로 명시한다. 사용자가 다른 대상을 지정했거나 Hub가 격리 작업을 배정했다면 그 경로를 사용한다. 다른 저장소는 명시된 작업 범위에서만 수정한다.
- 병렬 작업은 먼저 파일 담당을 나누고 공유 파일(`index.html`, `styles.css` 등)은 순차 게이트로 잠근다. 격리가 필요하면 전용 `.hub-worktrees/<track>` 폴더를 우선 사용하고 중첩 생성하지 않는다.
- 변경 전 작업 경로·Git 루트·현재 브랜치·미커밋 변경을 확인한다. 공유 폴더에서 다른 세션의 변경을 묶어 커밋하거나 임의로 브랜치 전환·stash·초기화하지 않는다.
- 별도 폴더를 썼다면 경로와 브랜치 또는 커밋, 병합 여부를 알린다. 실행 중이거나 미커밋·미병합·참조 중인 작업과 소유가 불명확한 작업은 보존한다. 원격 푸시·PR·기존 브랜치/폴더 삭제는 사용자 요청 시에만 수행한다.

### W3. dev_rust 네이티브 빌드 · 테스트 · 패키징
- 실행 엔트리는 `ccd.exe` / `hub-server.exe` / `ptyhost.exe` / `ai-usage.exe` 기준이다(퇴역한 JS 엔트리 참조 금지).
- 일상 개발 검증은 `scripts/build-fast.ps1` 및 `--target-dir dist/native-target` 캐시를 재사용한다.
- 수정 파일은 `node scripts/check-code-health.cjs`(U8 경량 위생 래칫)로 비대화 회귀를 점검한다.
- 릴리스 패키징은 `HUB_DESKTOP_TARGET` 지정 후 `scripts/package-desktop.ps1`로 수행하고, 완료 후 `dist/build-*`·`hub-fast-*`·`scratch-*` 잔여물과 테스트 잔류 프로세스가 없는지 확인한다.

### W4. UI/UX 수정 & 브라우저 QA
1. `ui-design-studio` 해당 레퍼런스와 `modern-web-guidance` 검색·조회
2. 기존 토큰·공용 컴포넌트 재사용, `tabular-nums`, `prefers-reduced-motion` 준수
3. `node scripts/check-sources.js` + Playwright 실제 렌더(데스크톱 1280px & 모바일 390px)
4. 콘솔 에러 0, `pageerror` 0, 수평 오버플로 없음, 키보드 탐색 확인

### W5. Hub CLI · GPU 대기열 · CHBook · 산출물
- Hub 세션은 `ccd ls`로 확인하고 `t:<id>`로 지정한다. 다른 세션에 입력하거나 계정을 바꾸는 작업은 사용자가 요청했을 때만 수행한다.
- 같은 폴더에서 독립 작업을 시작할 때는 `ccd new codex --cwd <폴더>` 또는 `ccd new claude --cwd <폴더>`를 사용한다. `--resume`은 기존 대화를 이어갈 때만 사용한다.
- GPU가 필요한 작업은 프로젝트 폴더에서 `ccd gpu run --mem 8G --est 30m --label train-test -- python train.py`처럼 실행한다. 예약 VRAM과 예상 시간은 실제 작업에 맞춘다. 원격 실행은 SSH 키나 Hub에 등록한 비밀번호를 사용하며, 비밀번호 방식은 Hub PC에서 실행한다.
- 결과는 `ccd artifact add <파일> --session t:<id>`로 등록한다. 워크스페이스 파일은 `ccd files find <이름> --cwd <폴더> --json`으로 검색한다.
- CHBook(PC·에이전트 간 이슈·메모 공유 보드)은 고정 URL(`https://web--chbook--2h22nb99gs2g.code.run`)과 `~/.agent-cli-hub/chbook.json`의 `hubId`를 사용한다. 설정 확인·접속 명칭 등록·연결 테스트는 Hub API(`/api/chbook/config`, `/api/chbook/ping`)와 `chbook` 스킬을 따르며, 게시글·답글·체크에 민감 정보를 올리지 않는다.

### W6. 오류 복구 · 검증 실패 · 재시도(Retry)
1. 실패 항목은 트래커(`docs/workplan/plan-state.js`)에 사유·로그와 함께 `verified_fail`/`retry`로 기록한다.
2. 1회차 실패는 직접 원인을 분석해 최소 수정 후 재검증한다.
3. 동일 원인으로 2회 연속 실패 시 맹목적 재시도를 중단하고 원인 재분류(`transient`/`persistent`/`pre_existing`) 및 전략 전환을 보고한다.
4. 모든 재시도는 직전 실패 증거의 해소를 검증한 뒤 통과(`verified_pass`) 처리한다.
