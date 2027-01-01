# Agent CLI Hub (`dev_rust`) 통합 개선 마스터 작업계획서 (v1.2.0)

> **최신 계획** [§8 재점검 및 Foxl 후속 작업](#8-2026-12-31-재점검과-foxl-비교-반영) · 83건(실행 80 · 보류 3)
> **2027-01-01 실행 결과** [검증 기록과 설치 후보](./VERIFY_DEV_RUST.md) · 실행 대상 80건 통과 · 방향 결정 보류 3건
> **검증 안내** [동작과 화면](./UI_ACTIONS.md) · [기존 기능 대응](./VERIFY_PARITY.md) · [범위와 결정](./VERIFY_LIMITS.md) · [재현 절차](./VERIFY_COMMANDS.md)
> **실행 근거** [Hermes 01~06](./HERMES_EVIDENCE.md) · [Hermes 07~12](./HERMES_EVIDENCE_07_12.md) · [현재 상태 및 재시도 기록](./tracker.html)
> §1~7은 기준 계획과 당시 상태를 보존한다. 실행 결과는 §8 이후의 근거와 트래커를 기준으로 확인한다.
> **원안 버전**: `v1.1.0` (2026-12-30 전면 재감사 반영)
> **대상 브랜치**: `dev_rust` · `dev_side` 원본 미간섭\
> **원요청 문서**: `로컬 작업 요청 원문 (배포 제외)` (66건)\
> **대화형 진행·검증 트래커**: [tracker.html](./tracker.html) (데이터 원본: [plan-state.js](./plan-state.js))

---

## 1. 개요 및 운영 기준

### 1.1 범위 요약
| 구분 | 건수 | 비고 |
|---|---|---|
| 원요청 전체 항목 (`#1` ~ `#66`) | **66건** | 누락 0건 (하단 §6 1:1 검증표 참고) |
| 실행 확정 대상 | **63건** | Wave 0 ~ Wave 4 |
| 방향 선택 대기 (Deferred) | **3건** | `#7`(회의 전사), `#16`(세션 재시작 번잡함), `#30`(채팅창 내 터미널) — 선택지 포함 수록 |
| `#62` 공통 에이전트 하네스 초안 | **규칙 6 + 워크플로우 6** | R1~R6 / W1~W6 전문 포함 (§3, `U8` 래칫 스크립트 연계) |
| `#66` `hermes-omh-reference` 선별 | **71건 전수** | 명세서 제목은 "52개"이나 실제 번호 항목 A~J **55건** + K~L **16건** = **71건** (§4) |
| `#66` 채택·변형 실행 묶음 | **32건 → 12개 태스크** | Adopt 14 + Adapt 18 → `OMH-01`~`OMH-12` (Defer 23 / Skip 16) |

### 1.2 v1.1.0 전면 재감사 변경 요약
Defer·Skip 45건 전체를 원문 명세 및 1~65번 요구사항과 재대조해 **9건을 조정**하고, 이 조정을 `Wave` · `Track` · `파일 소유권` · `하네스(#62)` · `세부 항목(#2,#4,#10,#14,#15,#18,#21,#22,#27,#29,#34,#36,#46,#47,#51,#53,#61,#62,#64,#65,#66)` · `트래커(tracker.html)` 전체에 반영했습니다.

- **승격 (`Skip` → `Adapt`, 4건)**: `K5`(모델별 `reasoning_effort` · `restart_pending`), `K10`(터미널 IME/quiet-done/busy-steady E2E 스펙 + 컨텍스트 피커 참고), `J3`(스케줄 블루프린트 템플릿 + 일시 보류 Hold 토글), `L3`(Playwright DOM·스크롤·깜박임·접기 지연 벤치마크)
- **격상 (`Skip` → `Defer`, 1건)**: `K7`(`rules-distill`/`ai-slop-cleaner`를 `#62` 하네스 유지와 연계되는 선택 스킬 후보로 보류)
- **조기 편입 (`Defer` → `Adapt`, 2건)**: `U8`(Wave 0 수정 파일 경량 코드 위생 래칫 `scripts/check-code-health.cjs`), `I4`(`#29/#61` 업데이트·무결성 감사 계약 결합)
- **설계 원칙 선반영 (`Defer` 유지, 2건)**: `U1`(Rewind 피커는 보류, 탐색 시 드래프트 비오염·인라인 액션·`Esc` 복귀 UX 원칙은 W2 G3/단축키에 반영), `I5`(전체 구현은 보류, 고아/깨진 세션 구조·계보 계약은 `#15/#47` 설계 시 참고)
- **신규 선행 태스크**: `OMH-11`(`U8, K10, L3` · W0~W1), `OMH-12`(`J3, I4` · W2~W3) 추가 (`OMH-01`~`OMH-12` 총 12개 태스크)

### 1.3 HTML 진행·검증 트래커 운영 방식
1. [tracker.html](./tracker.html)을 브라우저에서 직접(`file://`) 열면 [plan-state.js](./plan-state.js)를 읽어 전체 **66건**, **Wave 0~4**, **Track A~J**, **OMH 71건(`OMH-01`~`OMH-12`)**, **#62 하네스 전문**을 즉시 표시합니다.
2. 작업 진행 중 에이전트가 `plan-state.js`를 갱신하고, 사용자는 트래커 상단 **지금 새로고침** 또는 **자동 갱신(5초)** 으로 `%` 진행률과 각 항목의 **작업 내용 / 확인 항목 / 검증 결과**를 실시간 확인합니다.
3. 사용자가 항목별로 **`작업완료` / `통과(Pass)` / `실패(Fail)` / `다시하기(Retry)`** 판정과 사유 메모를 남기면 브라우저(`localStorage`)에 즉시 저장됩니다.
4. **`재시도 큐 & 내보내기` 탭**에서 실패·다시하기 항목을 묶어 **에이전트용 재시도 지시 프롬프트 복사** 또는 최신 **`plan-state.js` 다운로드**로 양방향 동기화합니다.

---

## 2. 병렬 실행 전략 & 파일 소유권 아키텍처

### 2.1 Wave 실행 의존성 다이어그램

```mermaid
flowchart LR
  W0["Wave 0: Track-0 (#62 하네스, #18 Fast 빌드, U8 래칫)"]
  TA["Track-A: 채팅/Goal/터미널 + K10 E2E (#65,#59,#34,#52,#31,#64,#44)"]
  TB["Track-B: 세션목록/성능/깜박임 + L3 벤치 (#2,#51,#10,#46,#45,#47,#55,#25)"]
  TC["Track-C: 사용량/인박스/릴레이 (#37,#42,#24,#43,#48)"]
  TD["Track-D: 위키/공통위키/Git/Floorplan (#40,#32,#39,#49)"]
  TE["Track-E: 스킬검사/실행설정/GemLatch (#1,#53,#63)"]
  TF1["Track-F1: 헤더/사이드바/메뉴/도구 + U1 원칙 (HTML·CSS 독점)"]
  TF2["Track-F2: Goal UI/테마/단축키/홈/버튼 + U1 원칙"]
  TG["Track-G: 일정/스케줄/음성 + OMH-12/J3 (#26,#27,#50)"]
  TH["Track-H: 빌드/업데이트/무결성/리포트 + OMH-12/I4·K5 (#57,#29,#61,#33)"]
  TI["Track-I: 애드온게이트/원격/백업/변환기 + I5 참고 (#8,#19,#20,#28,#15,#12)"]
  TJ["Track-J: #60 옵션4종 + #66 OMH-01~10 (선행 OMH-11·12 포함 32건)"]
  TBD["Deferred: #7, #16, #30 (방향 확정 후)"]

  W0 --> TA
  W0 --> TB
  W0 --> TC
  W0 --> TD
  W0 --> TE
  TA --> TF1
  TB --> TF1
  TC --> TF1
  TD --> TF1
  TE --> TF1
  TF1 --> TF2
  TF1 --> TG
  TF2 --> TH
  TF2 --> TI
  TG --> TI
  TH --> TJ
  TI --> TJ
  TBD -.-> TI
```

### 2.2 병렬 트랙 구성
| Wave | 트랙 | 포함 항목 | 주요 영역 | 선행/머지 게이트 |
|---|---|---|---|---|
| **W0** | `Track-0` | `#62`, `#18` (`OMH-11/U8`) | 공통 하네스 · Fast 빌드 · 수정 파일 위생 래칫 · 트래커 | Wave 1 전 `dev_rust` 반영 + `U8` 래칫 검사 |
| **W1** | `Track-A` | `#65, #59, #34, #52, #31, #64, #44` (`OMH-11/K10`) | 채팅·Goal·터미널 코어 & 렌더링 | `chat-send`, `terminal-viewer`, `K10` 터미널 E2E(IME/quiet-done/busy-steady) |
| **W1** | `Track-B` | `#2, #51, #10, #46, #45, #47, #55, #25` (`OMH-11/L3`, `I5` 참고) | 세션 목록·지연·DOM 안정화 | `sessions`, `L3` Playwright DOM/스크롤/깜박임 벤치(`<100ms`, CLS 0) |
| **W1** | `Track-C` | `#37, #42, #24, #43, #48` | 사용량·한도 버킷·인박스·릴레이 | `usage parity`, `alerts`, `relay` |
| **W1** | `Track-D` | `#40, #32, #39, #49` | 공통 위키·Git·Floorplan 바인딩 | `library`, `git-view`, `sessions wiki` |
| **W1** | `Track-E` | `#1, #53, #63` (`K5`/`K10` 참고) | 스킬 검사기·fast/모델·GemLatch | `vault`, `launch`, GemLatch 감사 |
| **W2** | `Track-F1` | `#4, #5, #13, #14, #17, #23, #35, #36, #38, #58` (`U1` 원칙) | 헤더·사이드바·메뉴·대화도구 정리 | **`index.html`/`styles.css` 독점**, F2 전 머지, `U1` Quiet Console UX |
| **W2** | `Track-F2` | `#3, #41, #6, #9, #11, #21, #22, #54, #56` (`U1` 원칙) | Goal UI·테마·단축키·홈·버튼 통일 | Playwright 1280/390 + 4테마 QA + `U1` Esc 복귀/드래프트 비오염 |
| **W2** | `Track-G` | `#26, #27, #50` (`OMH-12/J3`) | 일정·스케줄·음성 모드 | `schedule_*`, `calendar`, 블루프린트/홀드 토글 |
| **W3** | `Track-H` | `#57, #29, #61, #33` (`OMH-12/I4`, `K5`) | 업데이트 빌드·무결성 버튼·Discord/CHBook | `package-desktop.ps1`, `I4` 무결성 감사 계약, `K5` `restart_pending` |
| **W3** | `Track-I` | `#8, #19, #20, #28, #15, #12` (`I5` 참고) | 애드온 게이트·드라이브·다른기기·F_Converter·백업·SSH | `converter`, `backup`, `remote`, `chbook`, `I5` 구조/계보 계약 참고 |
| **W4** | `Track-J` | `#60`, `#66` (`OMH-01`~`OMH-10`) | 옵션형 안전/컨텍스트/협업 + OMH 잔여 채택분(선행 `OMH-11·12` 포함 총 32건) | 옵션 기본 OFF + 전체 릴리스 회귀 |
| **TBD** | `Track-TBD` | `#7`, `#16`, `#30` | 방향 선택 대기 3건 | 사용자 옵션 확정 후 해당 Wave 편입 |

### 2.3 파일 소유권 잠금 표 (충돌 방지)
| 파일 / 경로 | 독점 소유 트랙 | 잠금 규칙 |
|---|---|---|
| `scripts/check-code-health.cjs` | `Track-0` (W0) | 신규 생성 후 W1~W4 전 트랙은 읽기 전용 실행(`U8` 래칫) |
| `scripts/build-fast.ps1` | `Track-0` (W0) | W0 신규 생성, W1~W4에서 공용 사용 |
| `hub/public/index.html` | `Track-F1` (W2) | W1에서는 수정 금지, W2 `Track-F1` 머지 후 `Track-F2` 수정 |
| `hub/public/styles.css`, `components.css` | `Track-B` (W1 최소 토큰) → `Track-F1` (W2) → `Track-F2` (W2) | CSS 수정은 Wave당 1개 트랙만 허용; 필요 시 기능별 전용 CSS 파일 분리 |
| `hub/public/chat-ui.js`, `chat-answer.js`, `chat-progress-*.js` | `Track-A` (W1) → `Track-F2` (`#3/#41`) | W1 종료 후 W2 인계 |
| `hub/public/sidebar-ui.js`, `home-terms-ui.js` | `Track-B` (W1) → `Track-F1` (`#14/#23/#38`) → `Track-F2` (`#9/#11`) | 동일 파일 동시 병렬 편집 금지 |
| `hub/public/usage-ui.js`, `relay-ui.js`, `switch-gpu-ui.js` | `Track-C` (W1) → `Track-I` (`#20`) | W1 완료 후 W3 진행 |
| `hub/public/group-wiki.js`, `wiki-*.js`, `git-review-ui.js`, `project-floorplan.js` | `Track-D` (W1) | 타 트랙 접근 금지 |
| `hub/public/vault.js`, `project-execution-ui.js` | `Track-E` (W1) → `Track-F1` (`#35`) | W1 `Track-E` 머지 후 W2 레이아웃 압축 |
| `scripts/native-core/src/bin/hub-server/chat/`, `ptyhost/` | `Track-A` (W1) | `Track-E`(`#53`)는 `launch/`·`ptyhost/launch`만 접근 |
| `scripts/native-core/src/bin/hub-server/library/`, `project_memory/` | `Track-D` (W1) → `Track-J` (W4 `OMH-07`) | 순차 인계 |
| `scripts/package-desktop.ps1`, `scripts/installer/`, `desktop/src/integrity.rs` | `Track-H` (W3) | `Track-0`(`#18`)은 신규 `build-fast.ps1`·`check-code-health.cjs`만 생성 |

### 2.4 병렬 워크트리 운영 절차
1. 병렬 착수 시 각 트랙은 `dev_rust` 기준으로 전용 워크트리(`.hub-worktrees/wp-<track>`)에서 작업하고(단일 순차 트랙은 기존 `dev_rust` 사용 가능), 중첩 생성하지 않는다.
2. 각 트랙은 자신의 **단위·네이티브·Playwright 검증**과 **`node scripts/check-code-health.cjs`**(`U8` 수정 파일 래칫)를 통과한 뒤 `plan-state.js`의 해당 항목 상태를 갱신한다.
3. Wave 종료 시 `dev_rust`로 순차 병합하고 `node scripts/check-sources.js`, `npm --prefix hub test`, 해당 Wave 네이티브 스위트를 실행한다.
4. Rust 빌드는 항상 기존 `dist/native-target` 및 `HUB_DESKTOP_TARGET` 캐시를 재사용하며, 임시 `TEMP`는 작업 종료 시 삭제한다.

---

## 3. `#62` 공통 에이전트 하네스 신규 초안 (규칙 R1~R6 · 워크플로우 W1~W6 전문)

> **개편 배경**: 기존 하네스는 구 `ccd.js` 경로를 전제하고, 디스크·빌드 캐시 위생 규칙, `reported` vs `verified` 증거 구분, 병렬 워크트리 파일 잠금 절차, UI 실화면 QA, `GemLatch` 워크트리 예외 처리가 누락되어 있었습니다.  
> **동기화 대상**: `guidance/CLAUDE-block.md` (원본) → `~/.claude/CLAUDE.md` · `~/.codex/AGENTS.md` · Hub Vault harness sync(`scripts/native-core/src/bin/hub-server/snippets/catalog/dispatch/sync/harness/`).

### 3.1 공통 규칙 전문 (R1 ~ R6)
- **R1. 소통 · 정확성 · 가정 금지**
  - 사용자의 언어로 간결·명료하게 답한다.
  - 직접 읽지 않은 파일 경로, 심볼, 테스트 결과, 상태를 사실처럼 단정하지 않는다.
  - 해석이 여러 가지이거나 범위·비용·보안 영향이 달라질 때는 임의로 결정하지 않고 트레이드오프와 함께 먼저 확인한다.
- **R2. 단순성 · 외과적 최소 변경 · 코드 위생 래칫 (`U8`)**
  - 요청 범위를 넘는 추상화, 일회성 헬퍼, 불필요한 설정 옵션을 만들지 않는다.
  - 요청과 무관한 인접 코드·주석·포맷을 임의로 수정하거나 리팩토링하지 않는다.
  - 신규 파일은 2,000줄 이하·함수 300줄 이하를 지향하고, 이미 초과한 레거시 파일은 크기가 줄어드는 방향(ratchet)으로만 수정한다(`scripts/check-code-health.cjs` 연계).
- **R3. 증거 기반 완료 (`reported` vs `verified`)**
  - 에이전트의 자기 보고(`reported done`)와 실제 실행 검증 통과(`verified`)를 엄격히 분리한다.
  - 검증 실패 시 실패 기원을 `introduced`(이번 변경으로 새로 깨짐)와 `pre_existing`(원래 실패 중)으로 구분해 보고한다.
  - 실행하지 않은 검증은 통과처럼 표현하지 않고 미실행 사유를 명시한다.
- **R4. UI · 디자인 기준**
  - 모든 UI/UX·프런트엔드·모션·QA 작업은 `ui-design-studio`(해당 `references/01~08`) 라우팅과 `modern-web-guidance` 조회를 선행한다.
  - 하드코딩 색상(`#hex`) 대신 프로젝트 CSS 변수·디자인 토큰과 공용 컴포넌트를 재사용한다.
  - 로딩·빈 상태·오류·완료/대기 상태를 색상뿐 아니라 **텍스트·배지·아이콘**으로도 구분한다.
  - `Tab`·`Enter`·`Esc`·방향키·`:focus-visible` 및 1280px/390px 반응형, 콘솔 에러 0·`pageerror` 0을 실제 브라우저에서 확인한다.
- **R5. 디스크 · 빌드 캐시 · 프로세스 비간섭**
  - 빌드마다 임시 폴더나 전체 타깃 복사본을 누적하지 않는다. `native-core`는 `--target-dir dist/native-target`, `desktop`은 `HUB_DESKTOP_TARGET`으로 기존 캐시를 재사용한다.
  - `TEMP`/`TMP`는 실행별 격리 폴더로 제한하고 성공·실패 모두 정리한다.
  - 다른 에이전트 세션, 실행 중인 GPU 작업, 기존 Hub/PTY 프로세스(PID)를 임의로 중단·종료·방해하지 않는다.
- **R6. 보안 · 민감정보 · `GemLatch` MCP 경계**
  - `.token`, API 키, 비밀번호, 개인 데이터를 응답·로그·문서·커밋·CHBook·Discord 리포트에 절대 포함하지 않는다.
  - Git 프로젝트에서는 `GemLatch` `project_info`로 작업 루트를 확인하고 수정 시 `batch_read`의 `expected_sha256`과 `safe_patch`를 사용한다.
  - **워크트리 예외**: 별도 git worktree나 미바인딩 경로에서 `project_info`가 거부되거나 연결되지 않으면 타 프로젝트로 전환하지 말고 사용자에게 알린 뒤 로컬 도구로 안전 폴백한다. 외부 전송은 명시적 요청 시에만 수행한다.

### 3.2 공통 워크플로우 전문 (W1 ~ W6)
- **W1. 표준 작업 수명주기**
  1. 요구사항·현재 코드·선행 변경 확인
  2. 범위·파일 소유권·리스크·트레이드오프 확인
  3. 최소·외과적 코드 수정
  4. 구문·단위·실행/브라우저 검증
  5. 증거(명령·종료코드·핵심 수치·파일 링크) 포함 보고
- **W2. 병렬 작업 · Git · 워크트리**
  1. 변경 전 작업 경로·Git 루트·현재 브랜치·미커밋 변경 확인
  2. 병렬 트랙별 파일 담당을 선분리하고 공유 파일(`index.html`, `styles.css` 등)은 순차 게이트로 잠금
  3. 격리가 필요하면 전용 `.hub-worktrees/<track>` 워크트리를 사용하고 중첩 생성하지 않음
  4. 공유 폴더에서 타 세션 변경을 묶어 커밋하거나 임의로 브랜치 전환·stash·초기화하지 않음
  5. 원격 푸시·PR·브랜치/폴더 삭제는 사용자 요청 시에만 수행
- **W3. `dev_rust` 네이티브 빌드 · 테스트 · 패키징**
  1. 실행 엔트리는 `ccd.exe` / `hub-server.exe` / `ptyhost.exe` / `ai-usage.exe` 기준(구 `ccd.js`/`server.js` 참조 금지)
  2. 일상 개발 검증은 `scripts/build-fast.ps1`(#18) 및 `--target-dir dist/native-target` 재사용
  3. 수정 파일에 대해 `scripts/check-code-health.cjs`(`U8` 경량 위생 래칫) 확인
  4. 릴리스 패키징은 `HUB_DESKTOP_TARGET` 지정 후 `scripts/package-desktop.ps1` 실행
  5. 완료 후 `dist/build-*` 및 `scratch-*` 잔여 폴더와 테스트 잔류 프로세스가 없는지 확인
- **W4. UI/UX 수정 & 브라우저 QA**
  1. `ui-design-studio` 해당 레퍼런스와 `modern-web-guidance` 검색·조회
  2. 기존 토큰·공용 컴포넌트 재사용, `tabular-nums`, `prefers-reduced-motion` 준수
  3. 구문 검사(`check-sources.js`) + Playwright 실제 렌더(데스크톱 1280px & 모바일 390px)
  4. 콘솔 에러 0, `pageerror` 0, 수평 오버플로 없음, 키보드 탐색 확인
- **W5. GPU 대기열 · 원격 실행 · CHBook · 산출물**
  1. GPU 작업은 `ccd gpu run --mem <VRAM> --est <시간> --label <이름> -- <명령>`으로 대기열 등록
  2. 결과물은 `ccd artifact add <파일> --session t:<id>`로 등록
  3. 파일 탐색은 `ccd files find <이름> --cwd <폴더> --json` 사용
  4. CHBook 확인은 `/api/chbook/config`, `/api/chbook/ping` 사용 및 민감정보 업로드 금지
- **W6. 오류 복구 · 검증 실패 · 재시도(Retry)**
  1. 실패 항목은 `docs/workplan/plan-state.js` 및 트래커에 사유·로그와 함께 `verified_fail`/`retry`로 기록
  2. 1회차 실패는 직접 원인을 분석해 최소 수정 후 재검증
  3. 동일 원인으로 2회 연속 실패 시 맹목적 재시도를 중단하고 원인 재분류(`transient`/`persistent`/`pre_existing`) 및 전략 전환
  4. 모든 재시도는 직전 실패 증거의 해소를 검증한 뒤 통과 처리

> 참고(`K7`): 향후 하네스 유지보수가 반복되면 `rules-distill`/`ai-slop-cleaner`를 선택 스킬 후보로 검토합니다(현재 `Defer`).

---

## 4. `#66` `hermes-omh-reference` 전수 선별표 (71건) & 실행 태스크 (`OMH-01`~`OMH-12`)

> 출처: 로컬 참고 자료 + `folder_reference_deep_dive.md`\
> 참고: 문서 제목상 "A~J 52개"로 표기되어 있으나 실제 번호 항목은 **A~J 55건 + K~L 16건 = 총 71건**이며, 단 1건의 누락 없이 모두 선별했습니다.  
> 집계(v1.1.0): **Adopt 14건 · Adapt 18건 · Defer 23건 · Skip 16건 = 71건**

### 4.1 71건 전수 선별표
| ID | 영역 | 항목명 | 판정 | 태스크 | 연계 | 선별 사유 |
|---|---|---|---|---|---|---|
| `V1` | A | prepared vs observed 3단 증거 계약 & 실패 기원 | **Adopt** | `OMH-01` | `#66,#31` | `project-verification` 확장으로 바로 적용 가능 |
| `V2` | A | 작업 트리 지문(Working Tree Fingerprint) 변조 감지 | **Adopt** | `OMH-01` | `#66` | dirty tree 검증 무효화 보강 |
| `V3` | A | 답변 완료 무결성 & 허위 완료 린트 | **Adopt** | `OMH-01` | `#66,#31` | 미검증 완료 선언 경고 배지 |
| `V4` | A | 위임 전 위험 스캔(Handoff Risk Scan) | **Adapt** | `OMH-02` | `#66,#60` | 기존 `workspace-trust`/overlaps와 통합 |
| `V5` | A | Cross-Harness Paired Run 벤치마크 | Defer | — | `#66` | 고비용 장기 확장 과제로 보류 |
| `V6` | A | Web Visual QA 관측 계약 | **Adapt** | `OMH-02` | `#66` | `preview-check` 결과를 표준 리포트화 |
| `R1` | B | 작업 성향(Lane)별 모델 체인 & 명시적 Failover | **Adopt** | `OMH-03` | `#66,#53` | `project-auto-model` 확장(자동 계정 전환 제외) |
| `R2` | B | 로컬 LLM 자동 탐지 · `num_ctx` 검증 · 예산 튜닝 | **Adopt** | `OMH-03` | `#66` | 기존 `local-llm-*` 모듈에 경량 프리셋 추가 |
| `R3` | B | API Credential Pool 로테이션 & 모델별 쿨다운 | Defer | — | `#66` | 수동 계정 전환 보안 정책과 상충 검토 필요 |
| `R4` | B | 스트림 워치독 & 빈 응답 가드 | **Adopt** | `OMH-03` | `#66,#34` | 직접 스트림 경로 안정성 즉시 개선 |
| `R5` | B | 루프 고착 감지(Stuck Loop Guard) & Persistent | **Adopt** | `OMH-04` | `#66,#60` | `#60` `repeat-tool-reminder`와 직결 |
| `O1` | C | 소크라테스식 요구사항 인터뷰 & 커버리지 | Defer | — | `#66` | 설계 UX 별도 기획 후 검토 |
| `O2` | C | 3자 합의 플래닝(Planner/Architect/Critic) | Defer | — | `#66` | 토큰 비용 큼, 선택형 모드로 후순위 |
| `O3` | C | 2자 트리아지 합의(Maintainer vs Skeptic) | Defer | — | `#66` | 리뷰 기능 안정화 이후 검토 |
| `O4` | C | 동적 타입 워크플로우 차트 생성 | Defer | — | `#66` | 기존 Sugiyama DAG로 충분 |
| `O5` | C | 타깃 토폴로지 자동 적응 | Defer | — | `#66` | 단일/다중 전환 복잡도 대비 우선순위 낮음 |
| `O6` | C | 형제 태스크 HEAD 기반 Stash-Verify 격리 | **Adapt** | `OMH-05` | `#66,#60` | 비-worktree 병렬 작업 파일 스코프 경고로 변형 |
| `O7` | C | Zero-Context-Cost Code Execution RPC | **Adapt** | `OMH-06` | `#66,#63` | `#63` GemLatch Code Mode와 통합 설계 |
| `M1` | D | 프롬프트 캐시 불변 규율 & Cache Break 진단 | **Adopt** | `OMH-07` | `#66` | 직접 API 호출 비용 절감 핵심 |
| `M2` | D | 거버넌스 메모리 + Closet/Drawer 2계층 | **Adapt** | `OMH-07` | `#66,#40` | 기존 `memory-select`에 500/8000자 계층 우선 적용 |
| `M3` | D | 기각된 결정 재상정 방지 메모리 | **Adopt** | `OMH-07` | `#66,#40` | 반복 오제안 방지에 효과 큼 |
| `M4` | D | 토큰 예산 Recall Pack & Pre-boundary Flush | **Adapt** | `OMH-07` | `#66,#40` | 컨텍스트 80% 임계 플러시 연계 |
| `M5` | D | Task-Scoped Capability Projection | **Adapt** | `OMH-07` | `#66,#62` | 하네스/스킬 수 증가 대비 경량 투영 |
| `M6` | D | 정교한 컨텍스트 압축 파이프라인 | Defer | — | `#66` | CLI 자체 압축과 역할 중복 |
| `M7` | D | 도메인 인텔리전스 & 프로젝트 용어 캡처 | Defer | — | `#66` | 공통 위키(`#40`) 정상화 이후 검토 |
| `C1` | E | LSP 기반 심볼 정의/참조/리네이밍 | Defer | — | `#66` | 외부 LSP 의존성 관리 부담 큼 |
| `C2` | E | Codegraph 영향도 & UML 추출 | Defer | — | `#66,#32` | Floorplan 바인딩 수정(`#32`) 우선 |
| `C3` | E | 스킬 공급망 보안 감사 · AST 스캔 · 폐기 | **Adopt** | `OMH-09` | `#66,#1` | `#1` 스킬 검사기와 앱 스토어 보안 강화 |
| `C4` | E | 브라우저 작업 학습 → 스킬 자동 승격 | Defer | — | `#66` | Hub 미리보기의 1280px·390px 검증을 모두 통과한 입력·클릭 절차는 #81에서 구현했다. 범용 브라우저 작업 학습은 보류한다. |
| `C5` | E | 실사용 계측 기반 도구/스킬 자동 퇴역 | Defer | — | `#66` | 사용 계측 데이터 누적 선행 필요 |
| `U1` | F | Quiet Operator Console UX & Rewind | Defer | — | `#66,#4,#14,#21,#22,#36` | `Esc Esc` Rewind 피커는 U3 이후 보류하되, 탐색 시 드래프트 비오염·인라인 액션·`Esc` 복귀 UX 원칙은 W2 G3/단축키에 즉시 반영 |
| `U2` | F | 명령 위험도 분류 & 조건부 승인 Lease | **Adopt** | `OMH-09` | `#66` | quote-aware 위험 명령 분해 도입 |
| `U3` | F | 턴 단위 파일 체크포인트 & 단일 파일 복원 | **Adopt** | `OMH-09` | `#66` | 기존 `non-git-turn-snapshot` 보강 |
| `U4` | F | 원격 · 서버리스 샌드박스 실행 백엔드 추상화 | Defer | — | `#66,#12` | 로컬 Windows + SSH(`#12`) 우선 |
| `U5` | F | 다중 봇 공동 작업방(`omher`) | Defer | — | `#66` | 기존 coop/team 보완으로 충분 |
| `U6` | F | 대용량 문서 페이지 앵커 보존 읽기 | Defer | — | `#66` | 문서 파이프라인 고도화 단계 |
| `U7` | F | 트레이젝토리 압축 & RL/Eval Export | Skip | — | `#66` | 로컬 관제 허브 핵심 범위 외 |
| `U8` | F | 코드베이스 위생 래칫(Code Health Ratchet) | **Adapt** | `OMH-11` | `#66,#62,#18` | Wave 0에 수정 파일 대상 경량 위생 래칫 검사(`scripts/check-code-health.cjs`) 추가해 63건 병렬 리팩터링 비대화 방지 |
| `G1` | G | 실시간 양방향 음성 & 스트리밍 TTS | Skip | — | `#66,#50` | `#50` 기존 음성 UX 개선에 집중 |
| `G2` | G | GUI Computer Use & 브라우저 CDP/Vault | Skip | — | `#66` | Hub 보안 경계 및 범위 외 |
| `G3` | G | TUI 인라인 이미지 · 차트 · A2UI | Skip | — | `#66` | Hub는 이미 웹 UI 기반 |
| `G4` | G | Show-Reel(데모 영상) 제작 툴킷 | Skip | — | `#66` | 제품 런타임 범위 외 |
| `H1` | H | 학술/문헌 체계적 리뷰 & 주장-근거 검증 | Defer | — | `#66` | `research-harness` 별도 트랙 |
| `H2` | H | 프로바이더 중립 위키 블루프린트 내보내기 | Defer | — | `#66,#40` | 공통 위키(`#40`) 정상화 이후 검토 |
| `H3` | H | 비개발 도메인 워크플로우 패키지 | Skip | — | `#66` | 개발/연구 CLI 허브 정체성 외 |
| `I1` | I | 메타데이터 기반 Failure Mender | **Adopt** | `OMH-04` | `#66,#33` | 에러 원문 비노출 SHA-256 상관키 설계 우수 |
| `I2` | I | 재현 감사 & 외부 부작용 영수증 | Defer | — | `#66` | PR 자동화 확대 시 검토 |
| `I3` | I | 자식 프로세스 환경 격리 · 이그레스 제어 | **Adapt** | `OMH-09` | `#66,#60` | `#60` `sandbox-windows-acl` 옵션형 구현과 통합 |
| `I4` | I | 플러그인 자가 업데이트 감사 & 인자 정체성 | **Adapt** | `OMH-12` | `#66,#29,#61` | 업데이트 전/후 파일 무결성·변경 범위 감사 계약을 `#29`(업데이트)·`#61`(Agent CLI Hub 확인)에 결합 |
| `I5` | I | 세션 구조(Rescue) · 계보 입양 · 홈 퇴역 | Defer | — | `#66,#15,#47` | 구 홈 퇴역 등 전체 구현은 보류하되, 고아/깨진 세션 복구·계보 계약은 `#15`(백업/로드)·`#47`(열린 세션 플랫화) 설계 시 참고 |
| `J1` | J | ACP (Agent Client Protocol) 어댑터 | Defer | — | `#66` | 표준화 추이 확인 후 검토 |
| `J2` | J | MCP OAuth 인증 & Elicitation 폼 | Skip | — | `#66` | 현재 로컬 MCP 중심 운영 |
| `J3` | J | 크론 블루프린트 카탈로그 & 전달 홀드 | **Adapt** | `OMH-12` | `#66,#27` | `#27` 스케줄 개편에 프리셋 블루프린트 템플릿 + 일시 보류(Hold) 토글 결합 |
| `J4` | J | 온보딩 투어 · 팁 · 업적 · 메뉴바 | Skip | — | `#66` | 업적/투어 과잉 UI 배제 |
| `J5` | J | OMH 디자인 시스템 팔레트/레이아웃 | Skip | — | `#66` | Hub 기존 Astryx 토큰 유지 원칙 |
| `K1` | K | 플랜 진행 기반 동적 너지 예산 | **Adapt** | `OMH-04` | `#66,#52` | Goal/자동재촉 루프 폭주 방지 |
| `K2` | K | 툴 결과 Readback 상한 & 증거 라벨링 | **Adopt** | `OMH-08` | `#66,#60` | `#60` `spill-policy`/pruner와 시너지 |
| `K3` | K | 사후 불변 최종 리뷰 웨이브 | **Adapt** | `OMH-02` | `#66` | 병렬 머지 직후 커밋 고정 리뷰 게이트 |
| `K4` | K | 크리티컬 패스 병목 귀속 & 갭 거부 | Skip | — | `#66` | 현재 DAG 규모 대비 과도한 계측 |
| `K5` | K | 디스크·런타임 버전 불일치 감지 폴백 | **Adapt** | `OMH-03` | `#66,#29,#53,#61` | 모델 체인 per-entry `reasoning_effort` 전달 및 업데이트 후 실행 중 바이너리 불일치(`restart_pending`) 감지로 변형 적용 |
| `K6` | K | 문서 주장 vs 코드 불변식 감사 | Skip | — | `#66` | 현재 수동/리뷰로 충분 |
| `K7` | K | AI 슬롭 클리너 · 규칙 증류 · 본능 원장 | Defer | — | `#66,#62` | 본능 원장은 후순위이나 `rules-distill`/`ai-slop-cleaner`는 `#62` 하네스 유지와 연계되므로 선택 스킬 후보로 보류 |
| `K8` | K | 사전 지출 승인 카드(spend-gate) | Skip | — | `#66` | 구독형 CLI 중심 운영 |
| `K9` | K | 빌드 실패 클러스터 트리아지 | **Adapt** | `OMH-04` | `#66,#33` | 다중 실패 요약 및 리포트 품질 향상 |
| `K10` | K | 데스크톱 컨텍스트 피커 & 터미널 E2E 스펙 | **Adapt** | `OMH-11` | `#66,#34,#53,#64,#65` | `omher/e2e` 터미널 엣지케이스(한글 IME·quiet-done·busy-steady·antigravity) Playwright 스펙 이식 및 실행설정 컨텍스트 참고 |
| `L1` | L | 멀티 머신 디바이스 바인딩 & 전송 | Skip | — | `#66,#12` | 기존 Tailscale/원격 GPU로 대응 |
| `L2` | L | 봇 간 DM 체인 · 로스터 프로브 | Skip | — | `#66` | 범위 외 |
| `L3` | L | TUI 렌더링 성능 벤치마크 하네스 | **Adapt** | `OMH-11` | `#66,#2,#10,#46,#51` | Ink 스크립트 대신 Playwright DOM·스크롤·깜박임·접기 지연 벤치마크 하네스로 변형 적용 |
| `L4` | L | 자동 디스크 정리 & 보안 가이던스 플러그인 | **Adapt** | `OMH-10` | `#66,#18,#61` | 디스크 용량 관리와 직결(확인형 정리) |
| `L5` | L | AGY 스킬 & 머지 충돌 중재 스킬 | Skip | — | `#66` | 기존 Hub AGY 어댑터/병합 흐름 보유 |
| `L6` | L | 0-토큰 훅 역할 주입 | Skip | — | `#66` | 네이티브 CLI 내부 훅 제약으로 미채택 |

### 4.2 채택·변형 32건 → 12개 실행 태스크 (`OMH-01` ~ `OMH-12`)
| 태스크 | 포함 OMH ID | Wave/트랙 | 연계 항목 | 구현 목표 |
|---|---|---|---|---|
| `OMH-01` | `V1, V2, V3` | W4 / `Track-J` | `#31` | `reported done` vs `verified` 3단 배지, 실패 기원(`introduced`/`pre_existing`), dirty tree 해시 지문, 미검증 완료 문구 린트 |
| `OMH-02` | `V4, V6, K3` | W4 / `Track-J` | `#32, #60` | 위임 전 위험 스캔, `preview-check` 결과의 Web Visual QA 관측 리포트화, 머지 직후 읽기 전용 최종 리뷰 웨이브 |
| `OMH-03` | `R1, R2, R4, K5` | W4 / `Track-J` | `#53, #37, #29, #61` | 이기종 CLI/모델 폴백 체인(자동 계정 전환 제외), per-entry `reasoning_effort` 전달, 업데이트 후 실행 중 바이너리 불일치(`restart_pending`) 감지, 로컬 `num_ctx` 기반 프롬프트 다이어트, 스트림 워치독/빈 응답 가드 |
| `OMH-04` | `R5, K1, I1, K9` | W4 / `Track-J` | `#60, #52, #33` | 3·5·8회 반복 도구 권고(`#60`), 진행 기반 동적 너지 예산, SHA-256 상관키 Failure Mender, 빌드 실패 클러스터 매트릭스 |
| `OMH-05` | `O6` | W4 / `Track-J` | `#60` | 비-worktree 병렬 작업 형제 스코프 가드 + CAS 태스크 보드 + 수정 예정 경로 중복 사전 경고 |
| `OMH-06` | `O7` | W4 / `Track-J` | `#63` | Zero-Context-Cost Code Execution RPC (`GemLatch` Code Mode 연계 설계·프로토타입) |
| `OMH-07` | `M1, M2, M3, M4, M5` | W4 / `Track-J` | `#40, #62` | 프롬프트 캐시 불변 진단, Closet(500자)/Drawer(8000자) 2계층, 기각 결정 회상, 예산 Recall Pack, 태스크별 스킬 투영 |
| `OMH-08` | `K2` | W4 / `Track-J` | `#60` | 툴 결과 Readback 상한(2K/24K자) + 초과 출력 파일 스필/미리보기·경로 주입(`#60 spill-policy/pruner`) |
| `OMH-09` | `I3, U2, U3, C3` | W4 / `Track-J` | `#60, #1` | 옵션형 Windows ACL 격리(`windows-sys`), quote-aware 위험 명령 분해, 단일 파일 원자적 체크포인트 복원, 스킬 공급망 AST/시크릿 감사 |
| `OMH-10` | `L4` | W4 / `Track-J` | `#18, #61` | 오래된 임시 빌드/캐시 안전 점검 및 확인형 정리 플러그인 + 보안 가이던스 |
| **`OMH-11`** | **`U8, K10, L3`** | **W0~W1 / `Track-0/A/B`** | `#18, #62, #2, #10, #34, #46, #51, #53, #64, #65` | Wave 0 수정 파일 경량 코드 위생 래칫(`scripts/check-code-health.cjs`), Wave 1 터미널 한글 IME·quiet-done·busy-steady E2E 스펙 및 Playwright DOM·스크롤·깜박임·접기 지연 벤치마크 선행 적용 |
| **`OMH-12`** | **`J3, I4`** | **W2~W3 / `Track-G/H`** | `#27, #29, #61` | W2 `#27` 스케줄 개편에 프리셋 블루프린트 템플릿+일시 보류(Hold) 토글 결합, W3 `#29/#61`에 업데이트 전/후 파일 무결성·변경 범위 감사 계약 결합 |

### 4.3 Defer(23건) · Skip(16건) 보류·제외 근거 요약
- **Defer (23건)** — 타당한 보류·후속 검토 사유
  1. **선행 의존성 충족 후 진행 (8건)**: `C2`(Codegraph — `#32` Floorplan 바인딩 우선), `H2`·`M7`(위키 블루프린트·도메인 용어 — `#40` 공통 위키 정상화 선행), `C5`(미사용 스킬 자동 퇴역 — 실사용 계측 데이터 누적 선행), `C4`(범용 브라우저 학습은 보류, Hub 미리보기 검증은 `#81`에서 지원), `U4`(서버리스 샌드박스 — 로컬 Windows+SSH `#12` 우선), `U6`(PDF 페이지 앵커 — `#28` 변환기 내장 이후), `I2`(PR 전달 승인권·영수증 — 외부 쓰기 자동화 확대 시).
  2. **정책 충돌·토큰 비용·2차 로드맵 (12건)**: `R3`(Credential Pool 로테이션 — 수동 계정 전환 보안 정책 상충 검토 필요), `M6`(독자 컨텍스트 압축 — CLI 자체 압축과 중복), `O1`·`O2`·`V5`(인터뷰·3자 합의·Cross-Harness 벤치마크 — 가치 높으나 토큰 비용/신규 UX 필요로 2차 로드맵 최우선 후보), `O3`·`O4`·`O5`·`U5`·`C1`·`H1`·`J1`(트리아지·동적 차트·토폴로지·`omher` 작업방·LSP 서버·학술 리뷰 `research-harness`·ACP 어댑터 — 범위·의존성 대비 현 단계 우선순위 낮음).
  3. **원칙·계약 선참고 후 전체 구현 보류 (2건)**: `U1`(`Esc Esc` Rewind 피커만 보류, UX 원칙은 W2 G3/단축키 반영), `I5`(구 홈 퇴역 등 전체 구현 보류, 구조·계보 계약은 `#15/#47` 참고).
  4. **선택 스킬 후보 보류 (1건)**: `K7`(`instinct-ledger` 후순위, `rules-distill`/`ai-slop-cleaner`는 `#62` 하네스 유지와 연계해 선택 스킬 후보로 유지).
- **Skip (16건)** — 타당한 제외 사유
  1. **Hub 정체성·보안 경계 이탈 (8건)**: `G2`(GUI 제어/쿠키 볼트), `U7`(RL 데이터셋 Export), `G4`(홍보 영상 제작), `H3`(비개발 도메인), `L2`(봇 간 DM 체인), `J2`(원격 MCP OAuth), `K8`(외부 결제 지출 카드), `L1`(멀티 머신 디바이스 바인딩 — Tailscale/원격 GPU 대응).
  2. **아키텍처 불일치·기존 기능 중복·방향 반대 (8건)**: `G3`(TUI 인라인 그래픽 — 웹 GUI), `J4`(온보딩 투어·업적·메뉴바 — UI 다이어트와 반대), `J5`(OMH 딥퍼플 팔레트 — 기존 Astryx 토큰 충돌), `G1`(실시간 양방향 음성/TTS — `#50` 범위 초과), `L5`(Hermes용 AGY/머지 스킬 — 네이티브 보유), `L6`(0-토큰 `pre_llm_call` 훅 — 외부 CLI PTY 이식 불가), `K4`(DAG 크리티컬 패스 과잉 계측), `K6`(문서 주장 프로브 — 유지 비용 대비 낮은 우선순위).

---

## 5. 전체 66개 항목 상세 작업 명세서 (G1 ~ G11)

> 모든 항목의 상세 필드(원인, 수정 파일, 세부 작업, 확인 사항, 자동 검증, 재시도 상태)는 [plan-state.js](./plan-state.js)와 1:1 동기화됩니다.

### G1. 채팅 · Goal · SMART · 터미널 동기화 및 렌더링 (10건)
- **`#3` [W2 / Track-F2 / P1] Goal UI 개편 및 Codex 선택지 위치 이슈**: 테마 토큰 기반 Goal 바 재설계(진행중·일시중단·달성·실패 배지+진행바), 완료/중단/재개/직접 변경 버튼 인라인화, Codex goal 변경 시 비하단 선택지 위치 탐지·표시.
  - 파일: `hub/public/chat-progress-ui.js`, `chat-progress-view.js`, `chat-ui.js`, `styles.css`
  - 검증: Playwright Goal 상태 전환 + 4테마 대비 확인, `goal`/`goal-rounds` 네이티브 통과
- **`#30` [TBD / Track-TBD / P3 / 보류] 채팅창 탭 내부 터미널 효용성 검토**:
  - 옵션 A(실용): 기본 접힘 + 현재 실행 명령/상태 1줄 요약 바(클릭 시 펼침)
  - 옵션 B(재미 포함): 옵션 A + 실행 대기 시 인터랙티브 미니 상태 카드
- **`#31` [W1 / Track-A / P1] 다회차 진행률 도구활동 오추정 및 작업 내용 누락 수정**: 명시적 진행 보고 > 계획 단계 > 도구 요약 우선순위 고정, 추정치 배지 구분, 회차 전환 시 이전 설명 혼입 방지.
  - 파일: `chat-progress-ui.js`, `chat-progress-view.js`, `tool-activity-ui.js`, `scripts/native-core/.../history/`
- **`#34` [W1 / Track-A / P0] 최신 채팅창 답변 위치 어긋남 및 수동 갱신 버그**: 턴 완료/SSE 수신 시 자동 커서 재동기화 및 답변 렌더, `turnId/seq` 정렬 일치화, 하단 근처일 때만 자동 스크롤.
  - 파일: `chat-ui.js`, `chat-answer.js`, `chat-navigation.js`, `scripts/native-core/.../history/`
  - 검증: Playwright 스트림 답변 완료 자동 갱신, `chat-send`/`history`, **`OMH-11(K10)` 터미널 엣지케이스 E2E**(`term-ime-preview`, `term-quiet-done`, `term-busy-steady`, `terminals-antigravity`)
- **`#41` [W2 / Track-F2 / P2] SMART 버튼 표기 직관화**: 스위치 유지, 라벨 `"진행 보고"`(EN `"Progress"`) 및 1줄 툴팁/ARIA 설명 추가.
- **`#44` [W1 / Track-A / P2] 채팅창 탭 이동 시 스위치 애니메이션 재실행 수정**: 스위치 영역 탭 패널 외부 보존 또는 초기 mount 프레임 `data-no-anim` 적용.
- **`#52` [W1 / Track-A / P0] Goal/N회차 상시 `++` 누적 버그 수정**: 회차 카운터를 `goalId`/`goalRevision`에 스코핑, 목표 달성·새 Goal 지정 시 `1`로 리셋.
- **`#59` [W1 / Track-A / P1] `응답 중 / 답변 생성 중` 라벨 하단 외곽선 잘림·겹침 수정**: 첨부 이미지 하단 재현 확인됨. `chat-progress.css` 배지 컨테이너 `overflow: visible`, `block-size`/`padding`/`align-items` 보정.
- **`#64` [W1 / Track-A / P1] 터미널 하단부 렌더링 누락 원인 점검 및 자동 복구**: 탭 표시·폰트 로드·리사이즈 직후 `fit` + `refresh(0, rows-1)` 자동 실행, PTY rows 불일치 시 자동 resync, 수동 다시 그리기 보조 버튼.
  - 검증: Playwright 리사이즈/탭 복귀 하단 행 가시성 + **`OMH-11(K10)` 터미널 엣지케이스 E2E**
- **`#65` [W1 / Track-A / P0] 터미널의 `?` 질문 프롬프트 채팅창 미표시 버그 수정**: 첨부 이미지(`오류 물음표는 화면에 출력이 안됨.png`) 직접 확인됨. `? 사내 PC에 공유할 화면이...` + `•` 3개 선택지 블록이 채팅창에 누락됨 → 재현 픽스처 추가, 파서 question 메시지 추출 및 채팅 UI 질문 카드+선택지 렌더링.
  - 검증: `cargo test(question block parser)`, Playwright 재현 스크린샷 + **`OMH-11(K10)` 터미널 엣지케이스 E2E**

### G2. 세션 목록 · 성능 지연 · 생명주기 (7건)
- **`#2` [W1 / Track-B / P0] 세션 목록 지연 원인 규명 및 지연 사유 표기**: API 구간 계측(스캔/디스크/캐시/직렬화) + 프런트 렌더 ms 계측, 느릴 때만 원인 배지/툴팁 노출, 상위 병목 최적화.
  - 검증: `history/sessions` 벤치 P95 `< 100ms`, **`OMH-11(L3)` Playwright DOM·스크롤·지연 벤치마크 하네스(50+ 세션)**
- **`#16` [TBD / Track-TBD / P3 / 보류] 닫힌 터미널 재시작·CLI 변경 시 번잡함 해소**:
  - 옵션 A(실용): 동일 세션 슬롯 인플레이스 교체 + 이전 이력 접기
  - 옵션 B(재미 포함): 옵션 A + 대기 상태 선택형 미니 인터랙션(기본 OFF)
- **`#25` [W1 / Track-B / P2] 최근 기록 삭제 버튼 추가**: 행 호버/메뉴 삭제 버튼 + 확인/되돌리기 토스트 + `/api/recent/hide` 연동.
- **`#45` [W1 / Track-B / P1] 세션 목록 분기 표기 줄바꿈 방지 및 높이 고정**: `flex-wrap: nowrap`, 고정 `block-size`, `min-width: 0`, 말줄임+`title`.
- **`#47` [W1 / Track-B / P2] 열린 세션 목록 부모 체인 중첩 표시 제거**: 열린 세션 뷰는 1단계 플랫 렌더링, 계보는 상세/이력 뷰에서만 조회. **`I5` 세션 계보 입양 계약 참고**(고아/분기 관계 메타데이터 보존).
- **`#51` [W1 / Track-B / P0] 세션그룹 접기 2초 이상 지연 수정**: 낙관적 CSS/`hidden` 즉시 토글(`<50ms`), 저장은 비동기 디바운스, 접힌 그룹 내부 렌더 생략.
  - 검증: **`OMH-11(L3)` Playwright 접기 지연 벤치마크(클릭→DOM 반영 `< 50ms`)**
- **`#55` [W1 / Track-B / P3] 세션 목록 항목 호버 시 밑줄 제거**: `text-decoration: none` 명시(`:focus-visible` 링은 유지).

### G3. 헤더 · 사이드바 · 메뉴 · 대화도구 정리 (10건)
- **`#4` [W2 / Track-F1 / P1] 좌상단 팝오버(AGY·계정·Node) 및 상단 바(실행중·ChatGPT/Codex) 제거**: 핵심 서비스 상태만 간결히 재정렬. **`U1` Quiet Console UX 원칙 반영**(탐색 중 드래프트 비오염·인라인 액션·`Esc` 복귀).
- **`#5` [W2 / Track-F1 / P2] `...` 메뉴 계정 CLI 전환 제거 & 현재 세션 공유 이동**: 기존 중복 버튼 정리.
- **`#13` [W2 / Track-F1 / P2] 터미널/채팅 전환 버튼 제거**: 탭 구조로 단일화.
- **`#14` [W2 / Track-F1 / P1] 사이드 패널과 상단 패널 중복 제거**: 전역 탐색(사이드) vs 현재 세션 액션(상단) 역할 분리. **`U1` Quiet Console UX 원칙 반영**(패널 탐색·`Esc` 복귀 시 드래프트 비오염).
- **`#17` [W2 / Track-F1 / P1] 상단 헤더·좌상단 아이콘 겹침 및 중복 해소**: 360px~1920px 전 구간 비중첩 grid/flex 경계 확보.
- **`#23` [W2 / Track-F1 / P2] 멀티세션관제 제거**: 메뉴·버튼·라우트 참조·잔여 i18n 정리.
- **`#35` [W2 / Track-F1 / P1] 실행설정 겹침·추론 한글 제거·토글 취소 통합**: `min-width: 0`, 추론 표기 표준화(`low/medium/high/xhigh`), 실행설정 버튼 재클릭/Esc 토글로 취소 버튼 1칸 절감.
- **`#36` [W2 / Track-F1 / P2] 대화도구 정리**: 채팅 미니맵 제거, 3~4개 카테고리 그룹화, 호버/포커스 시 우측 1줄 설명 표시. **`U1` Quiet Console UX 원칙 반영**(도구 탐색 시 채팅 드래프트 비오염·`Esc` 복귀).
- **`#38` [W2 / Track-F1 / P2] 세션·세션그룹 우클릭 메뉴 개선**: 빈도·위험도 그룹 정렬, 뷰포트 경계 자동 플립, 방향키·Esc 탐색.
- **`#58` [W2 / Track-F1 / P2] 세션 `...` 메뉴 항목 줄바꿈 수정**: `white-space: nowrap`, 컨테이너 `min-inline-size` 확보.

### G4. UI 안정성 · 모션 · 테마 · 단축키 · 홈 (9건)
- **`#6` [W2 / Track-F2 / P2] 설정 화면 어색한 텍스트·표기 전면 수정**: `ko`/`en` 용어집 통일 및 누락 키 점검.
- **`#9` [W2 / Track-F2 / P2] 홈 스케줄·최근 대화 높이 고정 및 내부 스크롤**: 고정 높이 + 노출 건수 확대 + `overscroll-behavior: auto` 자연 위임.
- **`#10` [W1 / Track-B / P0] 주기 갱신 시 움찔거리는 UI 제거**: `tabular-nums`, 변경 노드만 패치, 동적 배지 최소 폭/높이 고정.
  - 검증: **`OMH-11(L3)` Playwright DOM·깜박임 벤치마크(CLS `== 0` 및 DOM 노드 identity 유지)**
- **`#11` [W2 / Track-F2 / P3] 즐겨찾기 버튼 호버 반전 대신 애니메이션**: 미세 배경 틴트 + `transform: scale` + `prefers-reduced-motion` 존중.
- **`#21` [W2 / Track-F2 / P1] 중복 단축키·팝업 버그 전수 수정**: 중앙 `keydown` 디스패처 + 팝업 스택(`Esc` 1회당 최상위 1개 닫기). **`U1` Quiet Console UX 원칙 반영**(`Esc` 복귀 시 탐색/초안 비오염).
- **`#22` [W2 / Track-F2 / P2] 단축키 사용성 재정리 & 사용자 커스텀 바인딩**: 레지스트리·입력 캡처·충돌 경고·`ui-prefs.json` 저장·초기화. **`U1` Quiet Console UX 원칙 반영**(`Esc` 복귀·인라인 액션 키 우선 보존).
- **`#46` [W1 / Track-B / P0] 웹 주기 갱신 시 엘리먼트 깜박임 수정**: `data-key` 기반 증분 DOM 패치, 동일 내용 쓰기 스킵, 포커스 보존.
  - 검증: **`OMH-11(L3)` Playwright DOM·깜박임 벤치마크(MutationObserver 무변경 쓰기 `0`)**
- **`#54` [W2 / Track-F2 / P2] 동일 형태 버튼 액션 통일**: `primary/ghost/icon/danger` 공용 트랜지션 토큰 통합.
- **`#56` [W2 / Track-F2 / P1] 테마 적용 시 깨지는 스타일·대비 수정**: 하드코딩 색상 감사 → 시맨틱 토큰 치환, 전 테마 대비 ≥ 4.5:1 검증.

### G5. 사용량 · 한도 · 알림 · 인박스 · 릴레이 (5건)
- **`#24` [W1 / Track-C / P2] 세션 토큰 금일 사용량 추가 표기**: 로컬 자정 기준 일별 집계 + 금일/누적 병렬 표기.
- **`#37` [W1 / Track-C / P0] AI 한도 임박 버킷 분리(5h vs 전체)**: `"5h 임박 91% · 주간 38%"`처럼 원인 버킷·남은 가능량·리셋 시각 명확 구분.
- **`#42` [W1 / Track-C / P0] 통합 인박스 사용량 알람 미해제 버그 수정**: 알람 고유 ID와 `seen/ack` 키 일치화, 중복 재생성 차단, 낙관적 해제.
- **`#43` [W1 / Track-C / P2] 채팅창 내부 현재 CLI 사용량 상시 표시**: 85% 조건 제거, 컴팩트 1줄 배지 상시 표시(85%+ 경고 강조).
- **`#48` [W1 / Track-C / P2] AI 릴레이 알람 확산(파동) 이펙트 복구**: `transform/opacity` 파동 복원 + `prefers-reduced-motion` 폴백.

### G6. 위키 · 공통 위키 · Git · 코드 구조 (4건)
- **`#32` [W1 / Track-D / P1] 코드 구조(Floorplan) 세션 실제 프로젝트 바인딩**: `session.projectRoot → primaryCwd → cwd → 선택 폴더` 우선순위 통일.
- **`#39` [W1 / Track-D / P1] 우측 Git·위키 슬라이드 패널 개선**: Git 버튼 라벨/워크스페이스 인식(`#32` 공유), 위키 가독성·목차·요약 위계 개선.
- **`#40` [W1 / Track-D / P0] 공통 위키 미적재 원인 규명 및 수정**: `project_memory/turns/classify.rs` 및 `library` 승격 조건 수정, 수동 승격 버튼·스코프 배지 추가.
- **`#49` [W1 / Track-D / P3] 그룹 위키 내부 세션 이동 버튼 제거**: 본문 읽기 영역 정돈.

### G7. 일정 · 스케줄 · 음성 모드 (3건)
- **`#26` [W2 / Track-G / P2] 일정·할일 수정, 기간 지정, 겹침 레이아웃 개선**: 클릭 즉시 드로어 수정, 시작≤종료 검증, 겹침 이벤트 가로 분할 배치.
- **`#27` [W2 / Track-G / P2] 스케줄 내부 관리 및 사용성 개편**: 상태+즉시실행/토글 통합, 크론 다음 실행 상시 미리보기, 이력 필터, **`OMH-12(J3)` 프리셋 크론 블루프린트 템플릿 + 일시 보류(Hold) 토글 추가**.
- **`#50` [W2 / Track-G / P2] 음성 지시 자동 Enter & 작업 종료 후 자동 복귀**: 인식 완료 자동 전송 토글 + 동일 세션 작업 종료 감지 후 복귀(세션 이동 시 취소).

### G8. 외부 연동 · 애드온 게이트 · 백업 · 변환기 (7건)
- **`#7` [TBD / Track-TBD / P3 / 보류] 회의 녹음·전사 연동**:
  - 옵션 A: 네이버 클로바 노트 연동 강화 (`apps/clova-note`, `plugins/call-digest`)
  - 옵션 B: `fastrepl/anarlog` 스타일 로컬 CLI 녹음·전사 연동
- **`#8` [W3 / Track-I / P1] 애드온 설치/활성 시에만 UI·알림 표기**: 공통 가용성 게이트 적용(CHBook 업데이트 알림·회의 전사·드라이브 등 미설치 시 폴링/UI 숨김).
- **`#12` [W3 / Track-I / P2] 외부 작업환경(SSH/SFTP 원격 폴더) 연결 편의성 개선**: 빠른 등록/테스트 폼, 최근 폴더 즐겨찾기, 한국어 진단 메시지.
- **`#15` [W3 / Track-I / P2] 백업 데이터 외부/저장 드라이브 적재 & 임시/정리 세션 로드**: 경로 검증, 메모리 읽기전용 임시 열기, 정리 데이터 기반 새 세션 생성, **`I5` 고아/깨진 세션 구조(Rescue)·계보 계약 참고**(원본 비파괴 검증).
- **`#19` [W3 / Track-I / P3] 구글 드라이브 활용성 개선 및 미사용 시 공간 절약**: `#8` 게이트 적용 + 연결 시 백업(`#15`)/산출물 연동.
- **`#20` [W3 / Track-I / P2] 다른 기기에서 열기 화면 단순화**: Tailscale HTTPS → LAN → 릴레이 자동 우선순위, 기본 단일 QR+링크, 고급 목록 `<details>` 접힘.
- **`#28` [W3 / Track-I / P2] `F_Converter` (Filee + Open Jellykit) 기본 기능 내장**: 사이드바·산출물 우클릭 직접 연결, 드롭→변환→산출물 등록 1흐름.

### G9. 스킬 검사기 · 실행설정 · 하네스 · GemLatch (4건)
- **`#1` [W1 / Track-E / P0] 활성 스킬 일괄검사 실행오류 40 수정·사전 안내·CLI/API 선택·Claude 스킬 검사 수정**: 사전 진단 API(`/api/vault/skill-check/env`), 설치 가이드 배너, 실행기 선택 UI, Claude Frontmatter/description 버그 수정.
- **`#53` [W1 / Track-E / P1] `fast` 모드 UI 추가 & 신규 모델 자동 반영**: Codex `/fast` 토글, 로컬 CLI/캐시 동적 모델 카탈로그 병합, **`OMH-03(K5)` 모델별 `reasoning_effort` 전달 및 `OMH-11(K10)` 컨텍스트 크기 피커 참고**.
- **`#62` [W0 / Track-0 / P0] 공통 에이전트 하네스 최신화**: §3의 `R1~R6` · `W1~W6` 확정 후 `guidance/CLAUDE-block.md`, `SKILL.md`, Vault harness sync 반영 + **`U8` 경량 위생 래칫(`scripts/check-code-health.cjs`) 연계 & `K7(rules-distill/ai-slop-cleaner)` 향후 선택 스킬 후보 기록**.
- **`#63` [W1 / Track-E / P2] `GemLatch` MCP 개선점 점검 & Code Mode/CLI 검토**: 7개 도구 실패 케이스(worktree 제약 등) 점검, `OMH-06`(`O7`) Code Mode/CLI 구동 설계.

### G10. 빌드 · 업데이트 · 무결성 · 오류 리포트 (5건)
- **`#18` [W0 / Track-0 / P0] 기능 개발용 Fast 빌드 스크립트**: `scripts/build-fast.ps1`(`-Target`, `-CheckOnly`, `-Test`), 캐시 재사용·임시 정리 + **`OMH-11(U8)` 수정 파일 대상 경량 코드 위생 래칫(`scripts/check-code-health.cjs`) 추가**.
- **`#29` [W3 / Track-H / P1] 업데이트 정상화 및 UI 개선**: 5상태 배지, 릴리스 노트/체크섬 표시, 실패 시 원복 안내 + **`OMH-12(I4)` 업데이트 전/후 파일 무결성·변경 범위 감사 계약 & `OMH-03(K5)` 실행 중 바이너리 불일치(`restart_pending`) 감지 결합**.
- **`#33` [W3 / Track-H / P2] 오류 로그 압축 + 정상 이미지 첨부 + Discord 푸시(CHBook 선적재)**: 민감정보 마스킹·ZIP 압축, 이미지 매직바이트/크기 검증, CHBook 이슈 선적재→Discord 웹훅 릴레이.
- **`#57` [W3 / Track-H / P1] Rust 빌드 시 업데이트 파일 동시 빌드**: `package-desktop.ps1`에서 `Setup.exe` + 업데이트 패키지/매니페스트/SHA-256 동시 산출.
- **`#61` [W3 / Track-H / P1] 버그 리포트 옆 `Agent CLI Hub 확인` 버튼**: `integrity.json` 무결성 검사 API + 누락/손상 파일 목록 및 복구/업데이트 안내 드로어 + **`OMH-12(I4)` 파일 무결성·변경 범위 감사 계약 & `OMH-03(K5)` `restart_pending` 감지 포함**.

### G11. 런타임 보안 · 컨텍스트 · Hermes/OMH 고도화 (2건)
- **`#60` [W4 / Track-J / P2] 옵션형 안전/컨텍스트/협업 4종**: ① `sandbox-windows-acl`(`windows-sys` 커널 토큰 격리) ② `spill-policy + tool-result-pruner`(`OMH-08`) ③ `repeat-tool-reminder` 3·5·8회 권고(`OMH-04`) ④ `agent-team` CAS 태스크 보드+파일 겹침 경고(`OMH-05`). 모두 기본 OFF opt-in.
- **`#66` [W4 / Track-J / P1] `hermes-omh-reference` 71건 선별 및 채택/변형 32건(`OMH-01`~`OMH-12`) 단계 적용**: §4 선별표(`Adopt 14 / Adapt 18 / Defer 23 / Skip 16`), W0~W1 `OMH-11`(`U8,K10,L3`) · W2~W3 `OMH-12`(`J3,I4`) 선행 결합, W4 `OMH-01`~`OMH-10` 단계 적용.

---

## 6. 1:1 완전 누락 검증표 (`#1` ~ `#66`)

| # | 그룹 | 트랙 | Wave | 상태 | # | 그룹 | 트랙 | Wave | 상태 | # | 그룹 | 트랙 | Wave | 상태 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `#1` | G9 | Track-E | W1 | pending | `#23` | G3 | Track-F1 | W2 | pending | `#45` | G2 | Track-B | W1 | pending |
| `#2` | G2 | Track-B | W1 | pending | `#24` | G5 | Track-C | W1 | pending | `#46` | G4 | Track-B | W1 | pending |
| `#3` | G1 | Track-F2 | W2 | pending | `#25` | G2 | Track-B | W1 | pending | `#47` | G2 | Track-B | W1 | pending |
| `#4` | G3 | Track-F1 | W2 | pending | `#26` | G7 | Track-G | W2 | pending | `#48` | G5 | Track-C | W1 | pending |
| `#5` | G3 | Track-F1 | W2 | pending | `#27` | G7 | Track-G | W2 | pending | `#49` | G6 | Track-D | W1 | pending |
| `#6` | G4 | Track-F2 | W2 | pending | `#28` | G8 | Track-I | W3 | pending | `#50` | G7 | Track-G | W2 | pending |
| `#7` | G8 | Track-TBD | TBD | **deferred** | `#29` | G10 | Track-H | W3 | pending | `#51` | G2 | Track-B | W1 | pending |
| `#8` | G8 | Track-I | W3 | pending | `#30` | G1 | Track-TBD | TBD | **deferred** | `#52` | G1 | Track-A | W1 | pending |
| `#9` | G4 | Track-F2 | W2 | pending | `#31` | G1 | Track-A | W1 | pending | `#53` | G9 | Track-E | W1 | pending |
| `#10` | G4 | Track-B | W1 | pending | `#32` | G6 | Track-D | W1 | pending | `#54` | G4 | Track-F2 | W2 | pending |
| `#11` | G4 | Track-F2 | W2 | pending | `#33` | G10 | Track-H | W3 | pending | `#55` | G2 | Track-B | W1 | pending |
| `#12` | G8 | Track-I | W3 | pending | `#34` | G1 | Track-A | W1 | pending | `#56` | G4 | Track-F2 | W2 | pending |
| `#13` | G3 | Track-F1 | W2 | pending | `#35` | G3 | Track-F1 | W2 | pending | `#57` | G10 | Track-H | W3 | pending |
| `#14` | G3 | Track-F1 | W2 | pending | `#36` | G3 | Track-F1 | W2 | pending | `#58` | G3 | Track-F1 | W2 | pending |
| `#15` | G8 | Track-I | W3 | pending | `#37` | G5 | Track-C | W1 | pending | `#59` | G1 | Track-A | W1 | pending |
| `#16` | G2 | Track-TBD | TBD | **deferred** | `#38` | G3 | Track-F1 | W2 | pending | `#60` | G11 | Track-J | W4 | pending |
| `#17` | G3 | Track-F1 | W2 | pending | `#39` | G6 | Track-D | W1 | pending | `#61` | G10 | Track-H | W3 | pending |
| `#18` | G10 | Track-0 | W0 | pending | `#40` | G6 | Track-D | W1 | pending | `#62` | G9 | Track-0 | W0 | pending |
| `#19` | G8 | Track-I | W3 | pending | `#41` | G1 | Track-F2 | W2 | pending | `#63` | G9 | Track-E | W1 | pending |
| `#20` | G8 | Track-I | W3 | pending | `#42` | G5 | Track-C | W1 | pending | `#64` | G1 | Track-A | W1 | pending |
| `#21` | G4 | Track-F2 | W2 | pending | `#43` | G5 | Track-C | W1 | pending | `#65` | G1 | Track-A | W1 | pending |
| `#22` | G4 | Track-F2 | W2 | pending | `#44` | G1 | Track-A | W1 | pending | `#66` | G11 | Track-J | W4 | pending |

---

## 7. 착수 전 체크리스트 (v1.1.0)
1. 본 문서 §3의 **`#62` 공통 하네스(R1~R6 · W1~W6, `U8` 래칫 연계)** 내용 승인/수정 사항 확인
2. 본 문서 §4의 **`#66` OMH 71건 선별(Adopt 14 / Adapt 18 / Defer 23 / Skip 16 → `OMH-01`~`OMH-12`)** 및 §4.3 보류/제외 사유 최종 확인
3. **Wave 0 (`Track-0`: `#62`, `#18`, `OMH-11/U8`) → Wave 1 (`Track-A~E` 5트랙 병렬, `OMH-11/K10·L3` 포함)** 착수 승인 여부 결정

## 8. 2026-12-31 재점검과 Foxl 비교 반영

이 절과 plan-state.js가 최신 실행 계획이다. §1~7은 원요청 66건의 기준선이다. 기존 66건 중 22건을 다시 열고 Foxl 비교 17건을 추가했다. 총 83건 중 실행 대상은 80건이며 #7·16·30은 방향 결정 대기 상태를 유지한다.

근거는 dev_rust 4d22b20f 작업 폴더 점검과 운영 세션에서 검토한 Foxl-0.11.7-analysis.md §1~18 및 Foxl-0.11.7-index.md다. 두 보고서는 로컬 operator 폴더에 있다. Foxl은 정적 분석이며 아래 후보는 Hub에 없는 기능으로 단정하지 않는다.

### 8.1 기존 작업 재점검

실패 5건(#4·28·33·52·57)은 원본 검사 실패이며 제품 결함 여부는 각 행에서 구분한다. 나머지 17건은 재확인 대상이다. 진행률은 재점검 항목을 추가한 체크리스트 기준이며 실제 구현 비율과 다를 수 있다.

우선 #60의 격리·충돌 검사와 #57의 패키징 입력을 확인한다. 다음으로 W0~W3 회귀와 #66 연결을 복구한다. 임시 테스트 보완 결과는 정식 통과에서 제외한다. 작업 중인 변경은 보존하고 최신 소스와 릴리스 바이너리를 구별한다.

| Wave | 원래 번호 | 재검증 조건 |
|---|---|---|
| W0 | #18 | 현재 checkout의 빌드 입력을 확인하고 #57과 함께 캐시 재사용·임시 폴더 정리를 검증한다. |
| W0 | #62 | 설치된 Claude·Codex의 agent-cli-hub 스킬과 operator/AGENTS.md의 ccd.js 안내를 점검한다. 네이티브 경로와 3개 CLI 하네스 동기화 결과를 대조한다. |
| W1 | #10 | 30초 이상 주기 갱신에서 CLS·DOM 동일성·입력 포커스를 측정한다. 기존 150ms 관측만으로 판정하지 않는다. |
| W1 | #31 | chat-progress-goal-view.test.js의 기대 99와 구현 상한 95 차이를 명세와 대조한다. 도구 활동과 명시 진행률을 따로 재현한다. |
| W1 | #34 | 실제 장시간 스트림 종료 시 버튼 조작 없이 최신 답변 위치와 자동 갱신을 확인한다. |
| W1 | #51 | 22개 그룹에서 클릭부터 DOM 반영까지 계획 기준 50ms 미만을 검사한다. 기존 자동 검사의 100ms 기준과 구분한다. |
| W1 | #52 | goal-rounds가 없는 chat-progress-rounds.test.js를 참조한다. 퇴역 모듈 의존 테스트를 정리하고 Rust의 완료·초기화·목표 변경 후 1회차 복귀를 실행기로 검증한다. |
| W1 | #64 | 기존 리사이즈·탭 복귀 증거에 더해 분할 창 하단 행과 IME·quiet-done·busy-steady 회귀를 확인한다. |
| W1 | #65 | 질문과 선택지 3개를 원본 사례와 대조한다. 실기기 미검증 및 원본 확보 여부를 기록한다. |
| W2 | #3 | 네 가지 테마에서 Goal 상태별 텍스트 대비 4.5:1과 실제 중단·재개·변경 동작을 측정한다. |
| W2 | #4 | check-native-wave2-qa.cjs:174 실패. app-core.js에 재등장한 실행 환경 · Hub / PTY 행을 제거하고 팝오버와 입력 초안을 원본 검사로 검증한다. |
| W2 | #17 | 360px와 1920px 양 끝을 포함해 헤더 요소 경계와 중복을 검사한다. |
| W2 | #22 | 사용자 지정 키 충돌 경고·저장·새로고침·1회 실행·초기화를 브라우저에서 연속 확인한다. |
| W2 | #56 | 테마별 실제 전경·배경 대비와 화면 캡처를 대조한다. 오버플로 검사와 구분한다. |
| W3 | #12 | 격리된 테스트 호스트에서 접속 점검→폴더 선택→세션 생성까지 검증한다. 실제 사용자 세션에는 입력하지 않는다. |
| W3 | #15 | backup-ui.js의 요약 복사·입력 기능에 별도 새 세션 생성 동작을 연결한다. 현재 초안 및 원본 백업 보존, 출처와 중복 생성 방지를 확인한다. |
| W3 | #28 | native-organize-tab.cjs의 sourceBar 모의 구현이 DOM을 만들지 않아 정리 버튼 대기가 실패했다. 실제 계약으로 수정하고 converter 및 드롭→변환→산출물 등록 E2E를 확인한다. |
| W3 | #33 | 기본 화면의 #btnBugReport 탐색 실패. 설정→시스템→진단 및 테스트로 진입해 모의 전송과 마스킹을 원본 테스트에 반영한다. |
| W3 | #57 | package-inputs.cjs 실패. 미추적 material.rs·merged.rs에 이어 wiki-blocks.css 오류가 관측됐다. 소유자별 입력 목록을 재확인하고 최신 커밋에서 Setup·Update·매니페스트·SHA-256을 함께 검증한다. |
| W3 | #61 | 설정→시스템에서 #btnHubCheck를 열도록 Wave 3 검사를 갱신한다. 설치본 손상 및 재시작 필요 상태를 재현한다. |
| W4 | #60 | ACL·CAS 설정의 실행 연결을 확인한다. 실제 자식 프로세스 격리와 파일 충돌 경고, 반복 권고 및 출력 제한을 각각 OFF/ON으로 비교한다. |
| W4 | #66 | OMH-01~12의 채택 32건별 호출부·동작·회귀 증거를 기록한다. 증거/리뷰, 모델 폴백, 반복·실패 분석, CAS, Code Mode, 기억, 2K/24K 문자 상한, ACL·명령 감사, 확인형 캐시 정리, 터미널 및 업데이트 검증을 포함한다. |

### 8.2 후속 작업 순서와 공통 완료 조건

W5에서 실행 ID·영수증·근거를 확정한다. W7 #79 승인 검사는 W5와 함께 선행한다. W6는 #40과 OMH-07의 자료 구조를 재사용하고 W7의 나머지 항목은 대응 기능 확인 후 차이만 보완한다. 같은 파일을 수정하는 작업은 순차 실행한다.

각 항목은 기존 호출부와 테스트 탐색 → 재현 → 부족한 부분만 구현 → 정상·실패·재접속 회귀 순서로 진행한다. 기존 기능으로 충족되면 증거만 남긴다. 커밋·실행본·명령·종료 코드·관측 결과를 기록한다. 외부 전송과 실계정 조작 없이 모의 데이터로 검증한다.

#### W5 · 실행 복구와 결과 추적

§17의 다섯 시나리오를 기존 실행 경로에서 먼저 재현한다.

| 번호 | 우선 | 작업 | 적용 범위 | 합격 기준 |
|---|---|---|---|---|
| #67 | P0 | 작업과 화면 재연결 분리 | 작업 ID와 연결 ID의 수명을 대조하고 기존 PTY·출력 위치·초안을 복원한다. | 실행 중 화면을 두 번 다시 열어도 PTY와 명령 실행 횟수가 그대로이고 누락 구간만 복원된다. |
| #68 | P0 | 전송 후 결과 불명 처리 | 전송 영수증과 작업 ID를 대조한다. 결과 불명 시 자동 재전송을 막고 확인 절차를 제공한다. | 전송 직후 연결을 끊고 재접속해도 도구 실행은 한 번이다. 미확인·실패·성공이 구분된다. |
| #69 | P0 | 하위 에이전트 결과 자동 수집·종합 | 부모·자식 실행 관계와 종료 상태를 보존한다. 결과 중복과 재귀 위임을 방지하고 취소·지연을 구분한다. | 자식 3개 중 성공 2개와 실패 1개를 순서 변경·중복 전달해도 부모 요약은 한 번이며 실패 근거가 남는다. |
| #70 | P0 | 예약 중복 방지와 누락 실행 이력 | 기존 WORKER_UNCERTAIN 처리 및 #27 Hold와 연결해 수동·예약 경합, 재시작 후 누락 정책을 검사한다. | 동일 예약 시각에 수동 요청이 겹쳐도 실행은 한 건이다. 보류·누락·재개 이력이 보이고 확인 전 중복 실행되지 않는다. |
| #71 | P1 | 산출물 버전과 검증 근거 연결 | 생성 세션·실행·파일 내용 지문·검증 결과를 버전별로 연결한다. #66 OMH-01과 판정을 공유한다. | 같은 경로의 파일을 수정하면 이전 증거는 보존되고 새 버전은 재검증 전까지 미검증으로 표시된다. |

#### W6 · 기억과 대화 검색

§9 및 세션의 기억 비교 7건을 #40·OMH-07과 통합한다.

| 번호 | 우선 | 작업 | 적용 범위 | 합격 기준 |
|---|---|---|---|---|
| #72 | P0 | 프로젝트 기억·과거 대화 통합 검색 | 프로젝트 기억, 허용된 원문과 공용 위키를 출처별로 조회해 중복을 제거한다. 자동 회상 OFF와 접근 범위를 지킨다. | 두 세션의 같은 결정을 하나로 묶고 근거로 이동할 수 있다. 권한 밖 프로젝트와 비밀값은 노출되지 않는다. |
| #73 | P0 | 검색 부족 시 제한된 재검색 | 정확 일치가 부족하면 일반어부터 제거하고 범위 내에서만 재검색한다. 기존 시간·길이·동시 처리 제한을 계측한다. | 정확 일치·희소·무결과·시간 초과 네 경우를 비교한다. 성공 시 재조회하지 않으며 실패해도 입력 전송은 계속된다. |
| #74 | P1 | 기억 신뢰도와 검증 상태 | 사용자 결정·관측·추정과 근거 변경을 구분한다. 최신성·중요도와 사용 이력을 순위에 반영한다. | 근거가 변경되면 이전 결론을 경고한다. 반복 조회만으로 검증 상태가 상승하지 않는다. |
| #75 | P1 | 동의어·의미 검색 비교 실험 | 한국어·영문 혼용 동의어를 먼저 비교한다. 로컬 의미 검색은 별도 실험으로 비용과 효과를 평가한다. | GPU 메모리 부족과 그래픽카드 용량 문제 등 동의 질의에서 상위 결과 적중률·오탐·지연을 기존 검색과 비교하고 채택 여부를 기록한다. |
| #76 | P1 | 기각·변경 결정의 이력 연결 | 기각·대체·철회 관계를 기록하고 #66의 기각 결정 회상을 실제 추천 경로에 연결한다. | 기각안 재등장 시 이유가 표시되고 사용자 번복 후에는 최신 결정과 과거 근거가 함께 조회된다. |
| #77 | P2 | 기존 회의록·산출물 검색 | #71의 버전과 이미 허용된 회의록의 발언 시각을 검색 결과에 연결한다. #7 신규 녹음은 보류한다. | 권한 있는 자료만 원문 시점으로 이동된다. 권한 회수·삭제 후 원문과 캐시가 재노출되지 않는다. |
| #78 | P2 | 선택형 일일 기억 요약 | 날짜별로 결정·실패·해결을 출처와 함께 요약한다. 명시적 활성화, 중복 방지와 요약 취소를 제공한다. | 같은 날 두 번 생성해도 중복이 없고 취소 시 원문이 유지된다. 비활성 상태에서 생성되지 않는다. |

#### W7 · 권한·연동·운영 검증

승인과 복구를 격리 환경에서 검증하고 외부 서비스 확장은 별도 판단한다.

| 번호 | 우선 | 작업 | 적용 범위 | 합격 기준 |
|---|---|---|---|---|
| #79 | P0 | 승인 수명과 재접속 복구 | 작업·대상·인자·기한을 승인과 연결하고 재접속 시 대기 상태를 복원한다. | 승인 중 연결 단절, 인자 변경, 취소, 만료와 중복 응답을 재현한다. 유효한 승인 한 번만 실행된다. |
| #80 | P1 | 모델 선택과 사용량 근거 | 모델 선택·폴백 이유, 실측 사용량과 추정 비용을 구분한다. #24·37·53·66과 연결하고 계정은 자동 전환하지 않는다. | 한도 임박·모델 불가·추정치 부재에서 선택 이유와 실제 사용량이 맞고 계정이 유지된다. |
| #81 | P1 | 스킬·MCP 변경 및 복구 | 기존 #1·63의 검사와 결합해 버전·출처·변경 권한을 비교하고 실패 시 이전 상태를 복원한다. | 모의 갱신 실패 후 이전 버전과 권한이 유지되고 민감정보가 진단에 남지 않는다. |
| #82 | P1 | 기기 권한과 알림 응답 중복 차단 | 기기 승인, 세션 열람, 제어, 알림 답장 권한을 구분하고 만료·철회를 처리한다. | 모의 기기에서 읽기 전용·철회·중복 답장을 재현한다. 권한 없는 전송은 0건이며 유효한 답장은 한 번만 처리된다. |
| #83 | P1 | 시작·업데이트·데이터 보존 검증 | #29·33·57·61과 함께 실행본·설치본 차이, 복구 상태, 로그 마스킹과 초기화 보존 범위를 표시한다. | 격리된 복제 데이터에서 업데이트 중단을 재현한다. 이전 버전 복구와 사용자 설정·세션 보존을 확인한다. |

### 8.3 Foxl 보고서 대조 범위

| 보고서 | Hub 작업 |
|---|---|
| §1~4 프로세스·시작·웹 경계·메시지 | #67·68·82·83 |
| §5~8 모델·하위 작업·도구·터미널 | #67~69·79~81, 기존 #52·60·63·66 |
| §9 기억·파일 | #71~78, 기존 #15·40 |
| §10~11 일정·이벤트·승인 | #70·79·82, 기존 #27·42 |
| §12~15 브라우저·기기·회의·메신저 | #77·79·82, 기존 #8·12·20·33·50 |
| §16~18 운영·비교·한계 | #67~71·80·83, 기존 #29·57·61 |

신규 녹음·전화, 원격 화면 제어, 범용 브라우저 조작, 메일·메신저 신규 연결은 권한·비용·배포 조건을 별도로 정할 때까지 보류한다. Foxl의 벡터 검색 사용 여부는 미확인이다. #75는 Hub 자체 비교 실험이다.

## 9. 2027-01-01 검증 결과

실행 대상 80건을 모두 검증했다. W0~W3은 61건 모두 통과했다. #62는 실사용 지침을 반영했고 #60은 실제 Windows 임시 격리 환경에서 검사했다. #66은 수정한 16차 서버의 설치·복구를 확인했다. #7·#16·#30은 원안의 방향 결정 대기 항목이다. [단계별 결과와 설치 후보](./VERIFY_DEV_RUST.md)에서 15차 전체 검사와 16차 변경 범위 검사, 설치 파일과 해시를 확인할 수 있다.
