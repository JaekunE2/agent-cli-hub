# GemLatch MCP 감사 및 Code Mode / CLI 설계 (`#63` · `OMH-06`)

> 작성일: 2026-12-30  
> 범위: GemLatch MCP 7개 도구 실패 사례 점검, 직접 CLI 래퍼 설계, `hermes-agent` `O7` 기반 Code Mode 브리지 청사진, GemLatch 저장소 조치 체크리스트.  
> 보안: 토큰·키·개인 경로/데이터 미포함 (R6).

> [!NOTE]
> 본 문서에서 `structured/tools/mcp/approve.rs` 및 `hermes-agent/tools/code_execution_rpc.py`는 현재 워크스페이스/레퍼런스 저장소에서 직접 확인한 코드이고, GemLatch 내부(`project.mjs`, `mcp.mjs`, `rpc.mjs`, `policy.toml`, `tools.json`) 라인 인용은 `#63` 감사 수집 근거를 정리한 항목입니다.

---

## 2026-12-31 dev_rust 확인 기록

- `project_info`가 반환한 Git 루트의 브랜치는 `dev_side`였다. 요청한 `dev_rust`는 별도 워크트리다. 해당 MCP 연결을 전환하지 않았고 그 연결로 `code_search`나 변경을 요청하지 않았다. 두 루트는 각각 `git branch --show-current`로 확인했다.
- 같은 날 22시 36분 KST에는 지정 경로에서 새로 시작한 Codex Fast 세션에서 독립 검증했다. 이 세션의 최초 `project_info`와 Git 루트는 모두 `dev_rust`였다. 기존 연결이나 설정을 변경하지 않았다.
- 전체 범위 `code_search` 두 요청은 각각 20초에 시간 초과됐다. 검색 범위를 파일별로 한정하자 긴 경로 테스트 함수는 Rust 시험 파일 4행과 당시 트래커 3588행에서, `quickApproval`은 13개 파일 55행에서 확인됐다. 메인 세션에서도 같은 시점에 `rg -n`으로 경로·행 수를 대조했다. 트래커 행 번호는 이후 갱신에 따라 이동한다.
- `batch_read`로 읽은 [저장 경로 검사](../../scripts/native-core/src/bin/hub-server/library/files/tests.rs) 21행과 로컬 SHA-256 접두부 `dd7856f91f4de8ae`가 일치했다. 이 결과는 새 세션의 읽기·검색 범위에 한정한다. 전체 범위의 검색 시간 문제는 남아 있다.
- Hub의 `POST /api/structured-chat/code-mode`는 현재 세션에 연결된 폴더에서만 읽기 작업을 묶는다. `scripts/native-core/src/bin/hub-server/structured/tools/code_mode.rs`와 `code_mode/read.rs`에서 허용 도구와 한도를 확인할 수 있다.
- 격리 서버에서 `HUB_NATIVE_DEV=1`, `CCD_TEST_STRUCTURED_PROVIDERS=codeMode`로 `node scripts/check-native-structured.cjs`를 실행했다. 종료 코드 0으로 `project_info`, `workspace_snapshot`, `code_search`, `batch_read`의 **허브 내부 동작**과 비밀값 마스킹, `safe_patch`·`scoped_exec` 거부를 확인했다. 실제 GemLatch 7개 도구를 전부 실행한 결과로 해석하면 안 된다.
- 아래의 직접 CLI 래퍼와 외부 GemLatch 변경은 설계·체크리스트 단계다. 별도 리스너를 열거나 저장소 바인딩을 바꾸지 않았다.

## 1. 7개 도구 점검 및 실패 원인

| # | 도구 | 목적 | 주요 실패·마찰 원인 | 근거 위치 |
|---|---|---|---|---|
| 1 | `project_info` | 현재 작업 루트·프로젝트 메타 조회 | CWD에 즉시 바인딩되며 별도 git worktree나 미바인딩 경로를 거부 | `project.mjs:21,33` |
| 2 | `workspace_snapshot` | 파일 트리·스냅샷 요약 | 미바인딩 worktree 거부 및 불투명 예외 캡처로 원인 구분 곤란 | `project.mjs:21,33`, `mcp.mjs:44` |
| 3 | `code_search` | 텍스트·패턴 검색 | 호출마다 `/health` 선행 체크로 지연 누적 + 응답 크기 상한 불일치 | `rpc.mjs:7`, `policy.toml` (64 KiB) vs `tools.json` (96 KiB) |
| 4 | `code_outline` | 심볼/구조 아웃라인 추출 | JS/TS/JSX 파일 파싱 공백(누락 심볼) 및 미지원 구문 처리 미흡 | `code_outline` JS 파서 갭 |
| 5 | `batch_read` | 다중 파일 읽기 + SHA-256 반환 | `policy.toml` 64 KiB 캡이 `tools.json` 96 KiB 스키마보다 먼저 절단; Hub 승인 프롬프트가 읽기 호출마다 매번 발생 | `policy.toml` vs `tools.json`, Hub `structured/tools/mcp/approve.rs:L4-L16` |
| 6 | `safe_patch` | `expected_sha256` 기반 단일 파일 패치 | 신규 파일 생성 시 `create: true` 요청을 거부하여 기존 파일 수정만 가능 | `safe_patch` 스키마·검증 로직 |
| 7 | `scoped_exec` | 제한된 명령(`git_status` 등) 실행 | 테스트·빌드 실행 불가(상태 조회 위주) + 실패 시 `mcp.mjs:44` catch가 상세 오류 코드를 소실 | `mcp.mjs:44` |

### 직접 확인한 Hub 측 승인 병목
- `scripts/native-core/src/bin/hub-server/structured/tools/mcp/approve.rs:L4-L16`:
  - `approve()`는 읽기 호출(`"로컬 MCP 읽기 호출 승인"`)에도 매 호출마다 `job.ask(&q, &token, &stop)`을 동기 대기합니다.
  - 또한 `detail.encode_utf16().count() > 1750` 제한, BiDi/Zero-width 문자 거부, `redaction::clean` 불일치 시 즉시 `INVALID`를 반환합니다.
  - 결과적으로 `batch_read`/`code_search` 연속 호출이 세션 흐름을 크게 끊습니다.

---

## 2. 직접 CLI 래퍼 설계 (`--root` 기반)

MCP 바인딩 제약과 매 호출 오버헤드를 우회하면서 `gemlatch.exe`의 정책 엔진과 감사 로그를 유지하기 위한 얇은 CLI 래퍼 규격입니다.

### 인터페이스
```text
gemlatch-cli --root <path> <tool> [json-args | --stdin] [--json]
```

### 동작 규약
1. **명시적 루트 전달**: 프로세스 CWD 추측 대신 `--root`를 절대 경로로 정규화해 HTTP JSON-RPC 페이로드에 명시합니다 (`project.mjs`의 eager bind 의존 제거).
2. **단일 헬스 확인·재사용**: 프로세스/배치 세션당 `/health`를 1회 확인(TTL 30s)하고, 실패 시에만 재확인합니다 (`rpc.mjs:7` 개선).
3. **JSON-RPC 전송**: 로컬 루프백(`127.0.0.1`) 전용 `gemlatch.exe` 엔드포인트로 호출하며, 인증 값은 환경 변수/표준 핸드셰이크로만 전달하고 CLI 인자·로그에 출력하지 않습니다.
4. **오류 코드 보존**: HTTP/RPC 오류 시 `{ ok: false, code, tool, message, retryable }` 형태로 구조화해 반환합니다 (`mcp.mjs:44` 불투명 catch 해소).
5. **크기 한도 단일화**: 요청/응답 버퍼 상한을 단일 설정(96 KiB 이상 또는 스트리밍/파일 스필)으로 정렬합니다.

---

## 3. O7 Code Mode 브리지 청사진 (`OMH-06` 연계)

`hermes-agent/tools/code_execution_rpc.py`의 파이프라인(`token check → allow-list → call budget → dispatch under output silence → log`)을 GemLatch / Hub에 맞게 사상합니다.

```mermaid
flowchart LR
  Agent["에이전트 코드 실행 셀"] -->|"JSON line (token + tool + args)"| RPC["로컬 RPC 루프 (UDS/TCP loopback)"]
  RPC --> Auth["상수시간 토큰 검증"]
  Auth --> Allow["Allow-list 검사 (7개 도구 한정)"]
  Allow --> Budget["호출 예산 체크 (max_tool_calls)"]
  Budget --> Dispatch["GemLatch / Hub 디스패처 (output silence)"]
  Dispatch --> Spill["응답 상한 & 대용량 스필"]
  Spill --> Log["RpcLog 영수증 기록"]
  Log --> Agent
```

### 핵심 설계 매핑 (`code_execution_rpc.py` 기준)
| `code_execution_rpc.py` 규약 | GemLatch / Hub 적용안 |
|---|---|
| `MAX_RPC_REQUEST_BYTES` | 단일 요청 라인 상한 강제 (예: 96 KiB ~ 4 MiB, `batch_read` 대량 본문 보호) |
| `_rpc_token_ok()` (`compare_digest`) | 세션별 임시 RPC 토큰을 바이트 단위 상수시간 비교, 빈 토큰은 fail-closed |
| `allowed_tools: frozenset` | Code Mode에서는 읽기/패치 허용 목록만 노출 (`device` 라우팅·무제한 셸 차단) |
| `max_tool_calls` + `RpcLog` | 단일 실행 셀당 호출 수 상한 강제 및 초과 시 `limit_error` 1건만 기록 |
| `tool_error()` (300자 절단) | 오류 메시지를 최대 300자로 요약·마스킹해 컨텍스트 오염 방지 |
| 승인 모델 (`approve.rs`) | 세션/프로젝트 루트 단위 읽기 전용 승인 캐시(TTL 또는 스코프 승인) 도입, 쓰기(`safe_patch`)는 SHA-256 + 경로 체크 유지 |

---

## 4. GemLatch 저장소 조치 체크리스트

- [ ] `project.mjs:21,33`: Eager CWD 바인딩을 제거하고 호출별 `--root`/`root` 인자 및 git worktree 경로 허용(저장소 common-dir 검증).
- [ ] `mcp.mjs:44`: 불투명 `catch`를 제거하고 원인 코드(`WORKTREE_UNBOUND`, `POLICY_LIMIT`, `RPC_UNAVAILABLE`, `CREATE_NOT_ALLOWED`)와 마스킹된 메시지를 반환.
- [ ] `policy.toml` ↔ `tools.json`: 응답/본문 상한을 단일 소스(최소 96 KiB)로 통일하고 초과 시 잘림 메타데이터(`truncated: true`, `totalBytes`) 반환.
- [ ] `rpc.mjs:7`: 매 호출 `/health` 호출을 제거하고 연결 재사용 또는 TTL 기반 헬스 캐시로 전환.
- [ ] `code_outline`: JS/TS 함수·클래스·export·arrow function 파싱 갭 보강 및 회귀 테스트 추가.
- [ ] `safe_patch`: `create: true` 옵션 지원(부모 디렉터리 검증 + 기존 파일 존재 시 충돌 거부).
- [ ] Hub `structured/tools/mcp/approve.rs`: 읽기 전용 도구(`batch_read`, `code_search`, `code_outline`, `workspace_snapshot`, `project_info`)에 세션/루트 단위 승인 옵션 추가.
- [ ] `gemlatch-cli` `--root` 래퍼 및 `OMH-06` Code Mode RPC 프로토타입 연동.
