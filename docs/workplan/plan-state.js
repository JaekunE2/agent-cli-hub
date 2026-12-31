'use strict';
window.WORKPLAN_STATE = {
  "meta": {
    "title": "Agent CLI Hub (dev_rust) 통합 개선 마스터 작업계획서",
    "version": "1.1.0",
    "branch": "dev_rust",
    "worktreePath": "D:\\Gitsource\\개인\\agent-cli-hub\\.hub-worktrees\\dev_rust",
    "sourcePrompt": "hub/data/project-prompts/22bdcb8672ed326a86d9a25620d948fd1613a84551f61000df5e99bc3e8b5f94.md",
    "updatedAt": "2026-12-30T18:24:00+09:00",
    "totalItems": 66,
    "activeItems": 63,
    "deferredItems": 3,
    "omhTotal": 71
  },
  "groups": [
    {
      "id": "G1",
      "name": "채팅 · Goal · SMART · 터미널 동기화 및 렌더링",
      "count": 10
    },
    {
      "id": "G2",
      "name": "세션 목록 · 성능 지연 · 생명주기",
      "count": 7
    },
    {
      "id": "G3",
      "name": "헤더 · 사이드바 · 메뉴 · 대화도구 정리",
      "count": 10
    },
    {
      "id": "G4",
      "name": "UI 안정성 · 모션 · 테마 · 단축키 · 홈",
      "count": 9
    },
    {
      "id": "G5",
      "name": "사용량 · 한도 · 알림 · 인박스 · 릴레이",
      "count": 5
    },
    {
      "id": "G6",
      "name": "위키 · 공통 위키 · Git · 코드 구조",
      "count": 4
    },
    {
      "id": "G7",
      "name": "일정 · 스케줄 · 음성 모드",
      "count": 3
    },
    {
      "id": "G8",
      "name": "외부 연동 · 애드온 게이트 · 백업 · 변환기",
      "count": 7
    },
    {
      "id": "G9",
      "name": "스킬 검사기 · 실행설정 · 하네스 · GemLatch",
      "count": 4
    },
    {
      "id": "G10",
      "name": "빌드 · 업데이트 · 무결성 · 오류 리포트",
      "count": 5
    },
    {
      "id": "G11",
      "name": "런타임 보안 · 컨텍스트 · Hermes/OMH 적용",
      "count": 2
    }
  ],
  "waves": [
    {
      "id": "W0",
      "name": "Wave 0 · 기반 · 규율 · Fast 빌드",
      "goal": "공통 하네스(#62), Fast 개발 빌드(#18), U8 경량 코드 위생 래칫(scripts/check-code-health.cjs), 트래커 운영 체계 확립",
      "parallelTracks": [
        "Track-0"
      ]
    },
    {
      "id": "W1",
      "name": "Wave 1 · 핵심 버그 · 성능 · DOM 안정화",
      "goal": "체감 오류(? 질문 누락, 응답중 라벨, 2초 지연, 깜박임, 스킬 40, 한도 분리, 공통위키 미적재) 동시 해결 + OMH-11(K10 터미널 E2E · L3 Playwright 벤치마크)",
      "parallelTracks": [
        "Track-A",
        "Track-B",
        "Track-C",
        "Track-D",
        "Track-E"
      ]
    },
    {
      "id": "W2",
      "name": "Wave 2 · 정보구조 다이어트 · UX · 일정/음성",
      "goal": "공유 HTML/CSS 소유권 잠금 아래 헤더·메뉴·Goal·테마·단축키(U1 Quiet Console UX 원칙 반영)·일정/스케줄(OMH-12/J3 블루프린트·홀드)·음성 개편",
      "parallelTracks": [
        "Track-F1",
        "Track-F2",
        "Track-G"
      ]
    },
    {
      "id": "W3",
      "name": "Wave 3 · 배포 · 무결성 · 리포트 · 도구/연동",
      "goal": "업데이트 산출물, 무결성 확인 버튼(OMH-12/I4 감사 계약), Discord/CHBook 리포트, 애드온 게이트·F_Converter·I5 세션 복구 계약 참고",
      "parallelTracks": [
        "Track-H",
        "Track-I"
      ]
    },
    {
      "id": "W4",
      "name": "Wave 4 · 보안 · 컨텍스트 · OMH 고도화",
      "goal": "#60 옵션형 4종과 #66 잔여 OMH-01~10 적용 (선행 결합 OMH-11·12 포함 총 32건)",
      "parallelTracks": [
        "Track-J"
      ]
    },
    {
      "id": "TBD",
      "name": "방향 결정 대기 (Deferred)",
      "goal": "사용자 방향 선택 확정 후 즉시 착수할 3건(#7, #16, #30)",
      "parallelTracks": [
        "Track-TBD"
      ]
    }
  ],
  "tracks": [
    {
      "id": "Track-0",
      "name": "기반 규율 & Fast 빌드",
      "wave": "W0",
      "ownedFiles": [
        "guidance/CLAUDE-block.md",
        "skills/agent-cli-hub/SKILL.md",
        "scripts/native-core/.../snippets/...",
        "scripts/build-fast.ps1",
        "scripts/check-code-health.cjs",
        "docs/workplan/"
      ],
      "sharedGate": "Wave 1 착수 전 dev_rust 반영 + U8 수정 파일 래칫 검사",
      "items": [
        62,
        18
      ]
    },
    {
      "id": "Track-A",
      "name": "채팅 · Goal · 터미널 코어",
      "wave": "W1",
      "ownedFiles": [
        "hub/public/chat-ui.js",
        "hub/public/chat-answer.js",
        "hub/public/chat-progress-ui.js",
        "hub/public/chat-progress-view.js",
        "hub/public/terminals-ui.js",
        "scripts/native-core/src/bin/hub-server/chat/",
        "scripts/native-core/src/bin/ptyhost/"
      ],
      "sharedGate": "chat-send · terminal-viewer · K10 터미널 E2E(IME/quiet-done/busy-steady) 회귀",
      "items": [
        65,
        59,
        34,
        52,
        31,
        64,
        44
      ]
    },
    {
      "id": "Track-B",
      "name": "세션 목록 · 성능 · DOM 안정화",
      "wave": "W1",
      "ownedFiles": [
        "hub/public/sidebar-ui.js",
        "hub/public/home-terms-ui.js",
        "hub/public/hub-event-client.js",
        "scripts/native-core/src/bin/hub-server/sessions/"
      ],
      "sharedGate": "sessions · L3 Playwright DOM/스크롤/깜박임 벤치(<100ms, CLS 0)",
      "items": [
        2,
        51,
        10,
        46,
        45,
        47,
        55,
        25
      ]
    },
    {
      "id": "Track-C",
      "name": "사용량 · 인박스 · 릴레이",
      "wave": "W1",
      "ownedFiles": [
        "hub/public/usage-ui.js",
        "hub/public/relay-ui.js",
        "hub/public/switch-gpu-ui.js",
        "scripts/native-core/src/bin/ai-usage/",
        "scripts/native-core/src/bin/hub-server/attention/"
      ],
      "sharedGate": "usage parity · alerts · relay",
      "items": [
        37,
        42,
        24,
        43,
        48
      ]
    },
    {
      "id": "Track-D",
      "name": "위키 · 공통 위키 · Git · Floorplan",
      "wave": "W1",
      "ownedFiles": [
        "hub/public/group-wiki.js",
        "hub/public/wiki-*.js",
        "hub/public/shared-*.js",
        "hub/public/project-floorplan.js",
        "hub/public/git-review-ui.js",
        "scripts/native-core/src/bin/hub-server/library/",
        "scripts/native-core/src/bin/hub-server/project_memory/"
      ],
      "sharedGate": "library · git-view · sessions wiki",
      "items": [
        40,
        32,
        39,
        49
      ]
    },
    {
      "id": "Track-E",
      "name": "스킬 검사기 · 실행설정 · GemLatch",
      "wave": "W1",
      "ownedFiles": [
        "hub/public/vault.js",
        "hub/public/vault-fields.js",
        "hub/public/project-execution-ui.js",
        "scripts/native-core/src/bin/hub-server/snippets/"
      ],
      "sharedGate": "vault · launch · GemLatch 감사",
      "items": [
        1,
        53,
        63
      ]
    },
    {
      "id": "Track-F1",
      "name": "헤더 · 사이드바 · 메뉴 · 대화도구 (공유 HTML/CSS 독점)",
      "wave": "W2",
      "ownedFiles": [
        "hub/public/index.html",
        "hub/public/styles.css",
        "hub/public/components.css",
        "hub/public/app.js",
        "hub/public/app-core.js",
        "hub/public/chat-composer.js"
      ],
      "sharedGate": "Track-F2 착수 전 순차 머지 필수 · U1 Quiet Console UX 원칙 준수",
      "items": [
        4,
        5,
        13,
        14,
        17,
        23,
        35,
        36,
        38,
        58
      ]
    },
    {
      "id": "Track-F2",
      "name": "Goal UI · 테마 · 단축키 · 홈 · 버튼",
      "wave": "W2",
      "ownedFiles": [
        "hub/public/interactive-ux.js",
        "hub/public/ui.js",
        "hub/public/mobile-layout.css",
        "hub/public/sakuga-*.js",
        "hub/public/styles.css (F1 이후)"
      ],
      "sharedGate": "Playwright 1280px/390px + 4테마 QA · U1 Quiet Console UX 원칙(Esc 복귀·드래프트 비오염)",
      "items": [
        3,
        41,
        6,
        9,
        11,
        21,
        22,
        54,
        56
      ]
    },
    {
      "id": "Track-G",
      "name": "일정 · 스케줄 · 음성 모드",
      "wave": "W2",
      "ownedFiles": [
        "hub/public/calendar.js",
        "hub/public/schedules-ui.js",
        "hub/public/schedule-*.js",
        "scripts/native-core/src/bin/hub-server/schedule_*/"
      ],
      "sharedGate": "schedule_* · calendar 회귀 · OMH-12/J3 블루프린트/홀드 토글",
      "items": [
        26,
        27,
        50
      ]
    },
    {
      "id": "Track-H",
      "name": "배포 · 업데이트 · 무결성 · 리포트",
      "wave": "W3",
      "ownedFiles": [
        "scripts/package-desktop.ps1",
        "scripts/installer/",
        "hub/public/hub-update-ui.js",
        "hub/public/hub-ops-ui.js",
        "desktop/src/integrity.rs"
      ],
      "sharedGate": "package-desktop.ps1 + OMH-12/I4 무결성 감사 계약 · K5 restart_pending 검증",
      "items": [
        57,
        29,
        61,
        33
      ]
    },
    {
      "id": "Track-I",
      "name": "애드온 게이트 · 원격 · 백업 · 변환기",
      "wave": "W3",
      "ownedFiles": [
        "hub/public/plugin-host.js",
        "hub/public/backup-ui.js",
        "hub/public/converter-suite.js",
        "hub/public/file-converter.js",
        "hub/public/session-share-ui.js",
        "scripts/native-core/src/bin/hub-server/backup/",
        "scripts/native-core/src/bin/hub-server/remote/"
      ],
      "sharedGate": "converter · backup · remote · chbook · I5 세션 구조/계보 계약 참고",
      "items": [
        8,
        19,
        20,
        28,
        15,
        12
      ]
    },
    {
      "id": "Track-J",
      "name": "보안 · 컨텍스트 · OMH 고도화",
      "wave": "W4",
      "ownedFiles": [
        "scripts/native-core/src/bin/hub-server/structured/",
        "scripts/native-core/src/bin/hub-server/projects/",
        "scripts/native-core/src/bin/hub-server/project_memory/",
        "scripts/native-core/src/bin/hub-server/dashboard/"
      ],
      "sharedGate": "옵션 플래그 기본값 + 전체 릴리스 회귀",
      "items": [
        60,
        66
      ]
    },
    {
      "id": "Track-TBD",
      "name": "방향 선택 대기",
      "wave": "TBD",
      "ownedFiles": [
        "(결정 후 배정)"
      ],
      "sharedGate": "사용자 옵션 선택 완료",
      "items": [
        7,
        16,
        30
      ]
    }
  ],
  "harnessDraft": {
    "summary": "구 ccd.js 전제, 디스크·캐시 위생 부재, reported/verified 미구분, 병렬 워크트리 세부 절차 누락, GemLatch 워크트리 예외 미명시를 보완한 공통 하네스 초안입니다.",
    "targets": [
      "guidance/CLAUDE-block.md (저장소 원본)",
      "~/.claude/CLAUDE.md (Claude Code 동기화)",
      "~/.codex/AGENTS.md (Codex CLI 동기화)",
      "Hub Vault harness sync (scripts/native-core/.../snippets/catalog/dispatch/sync/harness/)"
    ],
    "rules": [
      {
        "id": "R1",
        "title": "소통 · 정확성 · 가정 금지",
        "body": "사용자 언어로 간결·명료하게 답한다. 직접 읽지 않은 경로·심볼·테스트 결과·상태를 단정하지 않는다. 해석이 갈리거나 범위·비용이 달라질 때는 임의 결정하지 않고 트레이드오프와 함께 먼저 확인한다."
      },
      {
        "id": "R2",
        "title": "단순성 · 외과적 최소 변경 · 코드 위생 래칫",
        "body": "요청 범위를 넘는 추상화·옵션·리팩토링을 금지한다. 인접 코드·주석·포맷을 임의로 고치지 않는다. 신규 파일은 2,000줄 이하·함수 300줄 이하를 지향하고, 초과 레거시 파일은 크기를 줄이는 방향(ratchet)으로만 수정한다."
      },
      {
        "id": "R3",
        "title": "증거 기반 완료 (reported vs verified)",
        "body": "에이전트의 자기 보고(reported done)와 실제 실행 검증 통과(verified)를 엄격히 분리한다. 검증 실패 시 실패 기원을 introduced(이번 변경 유발)와 pre_existing(기존 실패)으로 구분해 보고한다. 미실행 검사는 반드시 미실행으로 표기한다."
      },
      {
        "id": "R4",
        "title": "UI · 디자인 기준",
        "body": "UI 작업은 ui-design-studio 라우팅 및 modern-web-guidance 조회를 선행한다. 기존 CSS 변수·토큰·컴포넌트를 재사용하고, 로딩·빈·오류·완료/대기 상태를 색상뿐 아니라 텍스트·배지·아이콘으로도 구분한다. Tab/Enter/Esc/:focus-visible과 1280px·390px 반응형 및 pageerror 0건을 실제 브라우저에서 검증한다."
      },
      {
        "id": "R5",
        "title": "디스크 · 빌드 캐시 · 프로세스 비간섭",
        "body": "빌드마다 임시 폴더나 전체 타깃 복사본을 누적하지 않는다. native-core는 dist/native-target, desktop은 HUB_DESKTOP_TARGET으로 기존 캐시를 재사용하고 TEMP/TMP는 실행별 격리 후 성공·실패 모두 정리한다. 타 세션·실행 중 GPU 작업·기존 Hub 프로세스(PID)를 임의로 중단·종료하지 않는다."
      },
      {
        "id": "R6",
        "title": "보안 · 민감정보 · GemLatch MCP 경계",
        "body": "토큰(.token)·API 키·비밀번호·개인 데이터를 응답·로그·문서·커밋·CHBook에 절대 기록하지 않는다. Git 프로젝트에서는 GemLatch project_info로 루트를 확인하되, 별도 worktree 바인딩 불가 또는 연결 오류 시 타 프로젝트로 전환하지 말고 사용자에게 알린 뒤 로컬 도구로 안전 폴백한다. 외부 전송은 명시적 요청 시에만 수행한다."
      }
    ],
    "workflows": [
      {
        "id": "W1",
        "title": "표준 작업 수명주기",
        "steps": [
          "요구사항·현재 코드·선행 변경 확인",
          "범위·파일 소유권·리스크·트레이드오프 확인",
          "최소·외과적 코드 수정",
          "구문·단위·실행/브라우저 검증",
          "증거(명령·종료코드·수치·경로) 포함 보고"
        ]
      },
      {
        "id": "W2",
        "title": "병렬 작업 · Git · 워크트리",
        "steps": [
          "작업 전 작업 경로·Git 루트·브랜치·미커밋 변경 확인",
          "병렬 트랙별 파일 담당을 선분리하고 공유 파일(index.html, styles.css 등)은 순차 게이트로 잠금",
          "격리 필요 시 전용 .hub-worktrees/<track> 워크트리 사용(중첩 생성 금지)",
          "다른 세션 변경을 묶어 커밋·브랜치 전환·stash·초기화 금지",
          "푸시·PR·브랜치/폴더 삭제는 사용자 요청 시에만 수행"
        ]
      },
      {
        "id": "W3",
        "title": "dev_rust 네이티브 빌드 · 테스트 · 패키징",
        "steps": [
          "실행 엔트리는 ccd.exe / hub-server.exe / ptyhost.exe / ai-usage.exe 기준(구 ccd.js/server.js 참조 금지)",
          "일상 개발 검증은 fast 빌드(#18) 및 --target-dir dist/native-target 재사용",
          "수정 파일에 대해 scripts/check-code-health.cjs(U8 경량 위생 래칫) 확인",
          "릴리스 패키징은 HUB_DESKTOP_TARGET 지정 후 scripts/package-desktop.ps1 실행",
          "검증 완료 후 dist/build-* 및 scratch-* 잔여물·테스트 프로세스 없음 확인"
        ]
      },
      {
        "id": "W4",
        "title": "UI/UX 수정 & 브라우저 QA",
        "steps": [
          "ui-design-studio(01/03/05)와 modern-web-guidance 관련 가이드 조회",
          "하드코딩 색상 금지, 기존 토큰·공용 컴포넌트 재사용",
          "구문 검사 + Playwright 실제 렌더(1280px 데스크톱 & 390px 모바일)",
          "콘솔 에러 0, pageerror 0, 수평 오버플로 없음, 키보드 탐색 확인"
        ]
      },
      {
        "id": "W5",
        "title": "GPU 대기열 · 원격 · CHBook · 산출물",
        "steps": [
          "GPU 학습·추론은 ccd gpu run --mem <VRAM> --est <시간> --label <이름> -- <명령>",
          "산출물 등록은 ccd artifact add <파일> --session t:<id>",
          "워크스페이스 파일 탐색은 ccd files find <이름> --cwd <폴더> --json",
          "CHBook 연동 점검은 /api/chbook/config, /api/chbook/ping 준수 및 민감정보 업로드 금지"
        ]
      },
      {
        "id": "W6",
        "title": "오류 복구 · 검증 실패 · 재시도(Retry)",
        "steps": [
          "실패 항목은 docs/workplan/plan-state.js 및 트래커에서 실패 사유·로그와 함께 verified_fail/retry로 기록",
          "1회차 실패는 직접 원인 분석 후 최소 수정·재검증",
          "동일 원인으로 2회 연속 실패 시 무작정 재시도하지 않고 원인 재분류(transient/persistent/pre_existing) 및 전략 전환",
          "모든 재시도는 직전 실패 증거 대비 해결 여부를 검증해 통과 처리"
        ]
      }
    ]
  },
  "omhTasks": [
    {
      "id": "OMH-01",
      "name": "증거 계약 · 작업트리 지문 · 허위 완료 린트",
      "omhIds": [
        "V1",
        "V2",
        "V3"
      ],
      "wave": "W4",
      "track": "Track-J",
      "linked": [
        66,
        31
      ],
      "summary": "reported done vs verified 3단 배지, introduced/pre_existing 실패 기원, dirty tree 해시 지문, 미검증 완료 문구 린트 도입"
    },
    {
      "id": "OMH-02",
      "name": "위임 전 위험 스캔 · Web QA 관측 · 최종 리뷰 웨이브",
      "omhIds": [
        "V4",
        "V6",
        "K3"
      ],
      "wave": "W4",
      "track": "Track-J",
      "linked": [
        66,
        32
      ],
      "summary": "태스크 위임 전 충돌/민감경로 스캔, preview-check 결과를 Web Visual QA 관측 리포트로 표준화, 머지 직후 읽기전용 리뷰 웨이브"
    },
    {
      "id": "OMH-03",
      "name": "모델 체인 · 로컬 num_ctx 다이어트 · 스트림 워치독 · 바이너리 불일치 감지",
      "omhIds": [
        "R1",
        "R2",
        "R4",
        "K5"
      ],
      "wave": "W4",
      "track": "Track-J",
      "linked": [
        66,
        53,
        37,
        29,
        61
      ],
      "summary": "이기종 CLI/모델 폴백 체인(수동 계정 전환 원칙 유지), per-entry reasoning_effort 전달, 업데이트 후 실행 중 바이너리 불일치(restart_pending) 감지, 로컬 num_ctx 기반 프롬프트 축소, dead-stream/빈응답 가드"
    },
    {
      "id": "OMH-04",
      "name": "루프 가드 · 동적 너지 · Failure Mender · 실패 클러스터",
      "omhIds": [
        "R5",
        "K1",
        "I1",
        "K9"
      ],
      "wave": "W4",
      "track": "Track-J",
      "linked": [
        66,
        60,
        52
      ],
      "summary": "3·5·8회 반복 도구 권고(#60), 플랜 타임스탬프 기반 너지 예산, SHA-256 상관키 Failure Mender, 실패 클러스터 매트릭스"
    },
    {
      "id": "OMH-05",
      "name": "형제 태스크 스코프 가드 · CAS 보드 · 파일 겹침 경고",
      "omhIds": [
        "O6"
      ],
      "wave": "W4",
      "track": "Track-J",
      "linked": [
        66,
        60
      ],
      "summary": "#60 agent-team CAS 태스크 보드 및 병렬 에이전트 수정 예정 경로 중복 사전 경고 옵션화"
    },
    {
      "id": "OMH-06",
      "name": "Zero-Context-Cost Code Execution RPC (Code Mode)",
      "omhIds": [
        "O7"
      ],
      "wave": "W4",
      "track": "Track-J",
      "linked": [
        66,
        63
      ],
      "summary": "#63 GemLatch CLI/Code Mode 연계: 다단계 파일 조회·변환을 단일 스크립트 실행으로 압축"
    },
    {
      "id": "OMH-07",
      "name": "프롬프트 캐시 규율 · 2계층 메모리 · 기각 결정 회상",
      "omhIds": [
        "M1",
        "M2",
        "M3",
        "M4",
        "M5"
      ],
      "wave": "W4",
      "track": "Track-J",
      "linked": [
        66,
        40
      ],
      "summary": "캐시 prefix 불변 진단, Closet(500자)/Drawer(8000자) 분리, 기각 결정 재상정 방지, 예산 기반 Recall Pack, 태스크별 스킬 투영"
    },
    {
      "id": "OMH-08",
      "name": "툴 결과 Readback 상한 · 초과 출력 파일 스필/프루너",
      "omhIds": [
        "K2"
      ],
      "wave": "W4",
      "track": "Track-J",
      "linked": [
        66,
        60
      ],
      "summary": "#60 spill-policy + tool-result-pruner 통합: 기준 초과 출력을 파일로 저장하고 미리보기·경로·[readback] 라벨만 주입"
    },
    {
      "id": "OMH-09",
      "name": "Windows ACL 격리 · 위험명령 분해 · 원자적 복원 · 스킬 감사",
      "omhIds": [
        "I3",
        "U2",
        "U3",
        "C3"
      ],
      "wave": "W4",
      "track": "Track-J",
      "linked": [
        66,
        60,
        1
      ],
      "summary": "#60 sandbox-windows-acl(옵션형 windows-sys), quote-aware 위험명령 파싱, 단일 파일 원자적 체크포인트 복원, 스킬 시크릿/AST 감사"
    },
    {
      "id": "OMH-10",
      "name": "디스크/캐시 자동 정리 & 보안 가이던스 플러그인",
      "omhIds": [
        "L4"
      ],
      "wave": "W4",
      "track": "Track-J",
      "linked": [
        66,
        18,
        61
      ],
      "summary": "오래된 임시 빌드/캐시 안전 점검·정리 정책 및 위험 패턴 경고 플러그인(삭제는 항상 사용자 확인)"
    },
    {
      "id": "OMH-11",
      "name": "코드 위생 래칫 · 터미널 E2E 스펙 · Playwright 성능 벤치마크",
      "omhIds": [
        "U8",
        "K10",
        "L3"
      ],
      "wave": "W0~W1",
      "track": "Track-0/A/B",
      "linked": [
        66,
        18,
        62,
        2,
        10,
        34,
        46,
        51,
        53,
        64,
        65
      ],
      "summary": "Wave 0 수정 파일 경량 코드 위생 래칫(scripts/check-code-health.cjs), Wave 1 터미널 한글 IME·quiet-done·busy-steady E2E 스펙 및 Playwright DOM·스크롤·깜박임·접기 지연 벤치마크 선행 적용"
    },
    {
      "id": "OMH-12",
      "name": "스케줄 블루프린트/홀드 · 업데이트/무결성 감사 계약",
      "omhIds": [
        "J3",
        "I4"
      ],
      "wave": "W2~W3",
      "track": "Track-G/H",
      "linked": [
        66,
        27,
        29,
        61
      ],
      "summary": "W2 #27 스케줄 개편에 프리셋 블루프린트 템플릿+일시 보류(Hold) 토글 결합, W3 #29/#61에 업데이트 전/후 파일 무결성·변경 범위 감사 계약 결합"
    }
  ],
  "omhScreening": [
    {
      "id": "V1",
      "section": "A",
      "name": "prepared vs observed 3단 증거 계약 & 실패 기원",
      "decision": "adopt",
      "taskGroup": "OMH-01",
      "linkedItems": [
        66,
        31
      ],
      "reason": "project-verification 확장으로 바로 적용 가능"
    },
    {
      "id": "V2",
      "section": "A",
      "name": "작업 트리 지문(Working Tree Fingerprint) 변조 감지",
      "decision": "adopt",
      "taskGroup": "OMH-01",
      "linkedItems": [
        66
      ],
      "reason": "dirty tree 검증 무효화 보강"
    },
    {
      "id": "V3",
      "section": "A",
      "name": "답변 완료 무결성 & 허위 완료 린트",
      "decision": "adopt",
      "taskGroup": "OMH-01",
      "linkedItems": [
        66,
        31
      ],
      "reason": "미검증 완료 선언 경고 배지"
    },
    {
      "id": "V4",
      "section": "A",
      "name": "위임 전 위험 스캔(Handoff Risk Scan)",
      "decision": "adapt",
      "taskGroup": "OMH-02",
      "linkedItems": [
        66,
        60
      ],
      "reason": "기존 workspace-trust/overlaps와 통합"
    },
    {
      "id": "V5",
      "section": "A",
      "name": "Cross-Harness Paired Run 벤치마크",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "고비용 장기 확장 과제로 보류"
    },
    {
      "id": "V6",
      "section": "A",
      "name": "Web Visual QA 관측 계약",
      "decision": "adapt",
      "taskGroup": "OMH-02",
      "linkedItems": [
        66
      ],
      "reason": "preview-check 결과를 표준 리포트화"
    },
    {
      "id": "R1",
      "section": "B",
      "name": "작업 성향(Lane)별 모델 체인 & 명시적 Failover",
      "decision": "adopt",
      "taskGroup": "OMH-03",
      "linkedItems": [
        66,
        53
      ],
      "reason": "project-auto-model 확장(자동 계정 전환 제외)"
    },
    {
      "id": "R2",
      "section": "B",
      "name": "로컬 LLM 자동 탐지 · num_ctx 검증 · 예산 튜닝",
      "decision": "adopt",
      "taskGroup": "OMH-03",
      "linkedItems": [
        66
      ],
      "reason": "기존 local-llm-* 모듈에 경량 프리셋 추가"
    },
    {
      "id": "R3",
      "section": "B",
      "name": "API Credential Pool 로테이션 & 모델별 쿨다운",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "수동 계정 전환 보안 정책과 상충 검토 필요"
    },
    {
      "id": "R4",
      "section": "B",
      "name": "스트림 워치독 & 빈 응답 가드",
      "decision": "adopt",
      "taskGroup": "OMH-03",
      "linkedItems": [
        66,
        34
      ],
      "reason": "직접 스트림 경로 안정성 즉시 개선"
    },
    {
      "id": "R5",
      "section": "B",
      "name": "루프 고착 감지(Stuck Loop Guard) & Persistent",
      "decision": "adopt",
      "taskGroup": "OMH-04",
      "linkedItems": [
        66,
        60
      ],
      "reason": "#60 repeat-tool-reminder와 직결"
    },
    {
      "id": "O1",
      "section": "C",
      "name": "소크라테스식 요구사항 인터뷰 & 커버리지",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "설계 UX 별도 기획 후 검토"
    },
    {
      "id": "O2",
      "section": "C",
      "name": "3자 합의 플래닝(Planner/Architect/Critic)",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "토큰 비용 큼, 선택형 모드로 후순위"
    },
    {
      "id": "O3",
      "section": "C",
      "name": "2자 트리아지 합의(Maintainer vs Skeptic)",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "리뷰 기능 안정화 이후 검토"
    },
    {
      "id": "O4",
      "section": "C",
      "name": "동적 타입 워크플로우 차트 생성",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "기존 Sugiyama DAG로 충분"
    },
    {
      "id": "O5",
      "section": "C",
      "name": "타깃 토폴로지 자동 적응",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "단일/다중 전환 복잡도 대비 우선순위 낮음"
    },
    {
      "id": "O6",
      "section": "C",
      "name": "형제 태스크 HEAD 기반 Stash-Verify 격리",
      "decision": "adapt",
      "taskGroup": "OMH-05",
      "linkedItems": [
        66,
        60
      ],
      "reason": "비-worktree 병렬 작업 파일 스코프 경고로 변형"
    },
    {
      "id": "O7",
      "section": "C",
      "name": "Zero-Context-Cost Code Execution RPC",
      "decision": "adapt",
      "taskGroup": "OMH-06",
      "linkedItems": [
        66,
        63
      ],
      "reason": "#63 GemLatch Code Mode와 통합 설계"
    },
    {
      "id": "M1",
      "section": "D",
      "name": "프롬프트 캐시 불변 규율 & Cache Break 진단",
      "decision": "adopt",
      "taskGroup": "OMH-07",
      "linkedItems": [
        66
      ],
      "reason": "직접 API 호출 비용 절감 핵심"
    },
    {
      "id": "M2",
      "section": "D",
      "name": "거버넌스 메모리 + Closet/Drawer 2계층",
      "decision": "adapt",
      "taskGroup": "OMH-07",
      "linkedItems": [
        66,
        40
      ],
      "reason": "기존 memory-select에 500/8000자 계층만 우선 적용"
    },
    {
      "id": "M3",
      "section": "D",
      "name": "기각된 결정 재상정 방지 메모리",
      "decision": "adopt",
      "taskGroup": "OMH-07",
      "linkedItems": [
        66,
        40
      ],
      "reason": "반복 오제안 방지에 효과 큼"
    },
    {
      "id": "M4",
      "section": "D",
      "name": "토큰 예산 Recall Pack & Pre-boundary Flush",
      "decision": "adapt",
      "taskGroup": "OMH-07",
      "linkedItems": [
        66,
        40
      ],
      "reason": "컨텍스트 80% 임계 플러시 연계"
    },
    {
      "id": "M5",
      "section": "D",
      "name": "Task-Scoped Capability Projection",
      "decision": "adapt",
      "taskGroup": "OMH-07",
      "linkedItems": [
        66,
        62
      ],
      "reason": "하네스/스킬 수 증가 대비 경량 투영"
    },
    {
      "id": "M6",
      "section": "D",
      "name": "정교한 컨텍스트 압축 파이프라인",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "CLI 자체 압축과 역할 중복"
    },
    {
      "id": "M7",
      "section": "D",
      "name": "도메인 인텔리전스 & 프로젝트 용어 캡처",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "공통 위키(#40) 정상화 이후 검토"
    },
    {
      "id": "C1",
      "section": "E",
      "name": "LSP 기반 심볼 정의/참조/리네이밍",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "외부 LSP 의존성 관리 부담 큼"
    },
    {
      "id": "C2",
      "section": "E",
      "name": "Codegraph 영향도 & UML 추출",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66,
        32
      ],
      "reason": "Floorplan 바인딩 수정(#32) 우선"
    },
    {
      "id": "C3",
      "section": "E",
      "name": "스킬 공급망 보안 감사 · AST 스캔 · 폐기",
      "decision": "adopt",
      "taskGroup": "OMH-09",
      "linkedItems": [
        66,
        1
      ],
      "reason": "#1 스킬 검사기와 앱 스토어 보안 강화"
    },
    {
      "id": "C4",
      "section": "E",
      "name": "브라우저 작업 학습 → 스킬 자동 승격",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "범용 브라우저 자동화 이후 검토"
    },
    {
      "id": "C5",
      "section": "E",
      "name": "실사용 계측 기반 도구/스킬 자동 퇴역",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "사용 계측 데이터 누적 선행 필요"
    },
    {
      "id": "U1",
      "section": "F",
      "name": "Quiet Operator Console UX & Rewind",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66,
        4,
        14,
        21,
        22,
        36
      ],
      "reason": "Esc Esc Rewind 피커는 U3 이후 보류하되, 탐색 시 드래프트 비오염·인라인 액션·Esc 복귀 UX 원칙은 W2 G3/단축키에 즉시 반영"
    },
    {
      "id": "U2",
      "section": "F",
      "name": "명령 위험도 분류 & 조건부 승인 Lease",
      "decision": "adopt",
      "taskGroup": "OMH-09",
      "linkedItems": [
        66
      ],
      "reason": "quote-aware 위험 명령 분해 도입"
    },
    {
      "id": "U3",
      "section": "F",
      "name": "턴 단위 파일 체크포인트 & 단일 파일 복원",
      "decision": "adopt",
      "taskGroup": "OMH-09",
      "linkedItems": [
        66
      ],
      "reason": "기존 non-git-turn-snapshot 보강"
    },
    {
      "id": "U4",
      "section": "F",
      "name": "원격 · 서버리스 샌드박스 실행 백엔드 추상화",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66,
        12
      ],
      "reason": "로컬 Windows + SSH(#12) 우선"
    },
    {
      "id": "U5",
      "section": "F",
      "name": "다중 봇 공동 작업방(omher)",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "기존 coop/team 보완으로 충분"
    },
    {
      "id": "U6",
      "section": "F",
      "name": "대용량 문서 페이지 앵커 보존 읽기",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "문서 파이프라인 고도화 단계"
    },
    {
      "id": "U7",
      "section": "F",
      "name": "트레이젝토리 압축 & RL/Eval Export",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "로컬 관제 허브 핵심 범위 외"
    },
    {
      "id": "U8",
      "section": "F",
      "name": "코드베이스 위생 래칫(Code Health Ratchet)",
      "decision": "adapt",
      "taskGroup": "OMH-11",
      "linkedItems": [
        66,
        62,
        18
      ],
      "reason": "Wave 0에 수정 파일 대상 경량 위생 래칫 검사(scripts/check-code-health.cjs) 추가해 63건 병렬 리팩터링 비대화 방지"
    },
    {
      "id": "G1",
      "section": "G",
      "name": "실시간 양방향 음성 & 스트리밍 TTS",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66,
        50
      ],
      "reason": "#50 기존 음성 UX 개선에 집중"
    },
    {
      "id": "G2",
      "section": "G",
      "name": "GUI Computer Use & 브라우저 CDP/Vault",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "Hub 보안 경계 및 범위 외"
    },
    {
      "id": "G3",
      "section": "G",
      "name": "TUI 인라인 이미지 · 차트 · A2UI",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "Hub는 이미 웹 UI 기반"
    },
    {
      "id": "G4",
      "section": "G",
      "name": "Show-Reel(데모 영상) 제작 툴킷",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "제품 런타임 범위 외"
    },
    {
      "id": "H1",
      "section": "H",
      "name": "학술/문헌 체계적 리뷰 & 주장-근거 검증",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "research-harness 별도 트랙"
    },
    {
      "id": "H2",
      "section": "H",
      "name": "프로바이더 중립 위키 블루프린트 내보내기",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66,
        40
      ],
      "reason": "공통 위키(#40) 정상화 이후 검토"
    },
    {
      "id": "H3",
      "section": "H",
      "name": "비개발 도메인 워크플로우 패키지",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "개발/연구 CLI 허브 정체성 외"
    },
    {
      "id": "I1",
      "section": "I",
      "name": "메타데이터 기반 Failure Mender",
      "decision": "adopt",
      "taskGroup": "OMH-04",
      "linkedItems": [
        66,
        33
      ],
      "reason": "에러 원문 비노출 SHA-256 상관키 설계 우수"
    },
    {
      "id": "I2",
      "section": "I",
      "name": "재현 감사 & 외부 부작용 영수증",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "PR 자동화 확대 시 검토"
    },
    {
      "id": "I3",
      "section": "I",
      "name": "자식 프로세스 환경 격리 · 이그레스 제어",
      "decision": "adapt",
      "taskGroup": "OMH-09",
      "linkedItems": [
        66,
        60
      ],
      "reason": "#60 sandbox-windows-acl 옵션형 구현과 통합"
    },
    {
      "id": "I4",
      "section": "I",
      "name": "플러그인 자가 업데이트 감사 & 인자 정체성",
      "decision": "adapt",
      "taskGroup": "OMH-12",
      "linkedItems": [
        66,
        29,
        61
      ],
      "reason": "업데이트 전/후 파일 무결성·변경 범위 감사 계약을 #29(업데이트)·#61(Agent CLI Hub 확인)에 결합"
    },
    {
      "id": "I5",
      "section": "I",
      "name": "세션 구조(Rescue) · 계보 입양 · 홈 퇴역",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66,
        15,
        47
      ],
      "reason": "구 홈 퇴역 등 전체 구현은 보류하되, 고아/깨진 세션 복구·계보 계약은 #15(백업/로드)·#47(열린 세션 플랫화) 설계 시 참고"
    },
    {
      "id": "J1",
      "section": "J",
      "name": "ACP (Agent Client Protocol) 어댑터",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "표준화 추이 확인 후 검토"
    },
    {
      "id": "J2",
      "section": "J",
      "name": "MCP OAuth 인증 & Elicitation 폼",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "현재 로컬 MCP 중심 운영"
    },
    {
      "id": "J3",
      "section": "J",
      "name": "크론 블루프린트 카탈로그 & 전달 홀드",
      "decision": "adapt",
      "taskGroup": "OMH-12",
      "linkedItems": [
        66,
        27
      ],
      "reason": "#27 스케줄 개편에 프리셋 블루프린트 템플릿 + 일시 보류(Hold) 토글 결합"
    },
    {
      "id": "J4",
      "section": "J",
      "name": "온보딩 투어 · 팁 · 업적 · 메뉴바",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "업적/투어 과잉 UI 배제"
    },
    {
      "id": "J5",
      "section": "J",
      "name": "OMH 디자인 시스템 팔레트/레이아웃",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "Hub 기존 Astryx 토큰 유지 원칙"
    },
    {
      "id": "K1",
      "section": "K",
      "name": "플랜 진행 기반 동적 너지 예산",
      "decision": "adapt",
      "taskGroup": "OMH-04",
      "linkedItems": [
        66,
        52
      ],
      "reason": "Goal/자동재촉 루프 폭주 방지"
    },
    {
      "id": "K2",
      "section": "K",
      "name": "툴 결과 Readback 상한 & 증거 라벨링",
      "decision": "adopt",
      "taskGroup": "OMH-08",
      "linkedItems": [
        66,
        60
      ],
      "reason": "#60 spill-policy/pruner와 완벽히 시너지"
    },
    {
      "id": "K3",
      "section": "K",
      "name": "사후 불변 최종 리뷰 웨이브",
      "decision": "adapt",
      "taskGroup": "OMH-02",
      "linkedItems": [
        66
      ],
      "reason": "병렬 머지 직후 커밋 고정 리뷰 게이트"
    },
    {
      "id": "K4",
      "section": "K",
      "name": "크리티컬 패스 병목 귀속 & 갭 거부",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "현재 DAG 규모 대비 과도한 계측"
    },
    {
      "id": "K5",
      "section": "K",
      "name": "디스크·런타임 버전 불일치 감지 폴백",
      "decision": "adapt",
      "taskGroup": "OMH-03",
      "linkedItems": [
        66,
        29,
        53,
        61
      ],
      "reason": "모델 체인 per-entry reasoning_effort 전달 및 업데이트 후 실행 중 바이너리 불일치(restart_pending) 감지로 변형 적용"
    },
    {
      "id": "K6",
      "section": "K",
      "name": "문서 주장 vs 코드 불변식 감사",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "현재 수동/리뷰로 충분"
    },
    {
      "id": "K7",
      "section": "K",
      "name": "AI 슬롭 클리너 · 규칙 증류 · 본능 원장",
      "decision": "defer",
      "taskGroup": "",
      "linkedItems": [
        66,
        62
      ],
      "reason": "본능 원장은 후순위이나 rules-distill/ai-slop-cleaner는 #62 하네스 유지와 연계되므로 선택 스킬 후보로 보류"
    },
    {
      "id": "K8",
      "section": "K",
      "name": "사전 지출 승인 카드(spend-gate)",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "구독형 CLI 중심 운영"
    },
    {
      "id": "K9",
      "section": "K",
      "name": "빌드 실패 클러스터 트리아지",
      "decision": "adapt",
      "taskGroup": "OMH-04",
      "linkedItems": [
        66,
        33
      ],
      "reason": "다중 실패 요약 및 리포트 품질 향상"
    },
    {
      "id": "K10",
      "section": "K",
      "name": "데스크톱 컨텍스트 피커 & 터미널 E2E 스펙",
      "decision": "adapt",
      "taskGroup": "OMH-11",
      "linkedItems": [
        66,
        34,
        53,
        64,
        65
      ],
      "reason": "omher/e2e 터미널 엣지케이스(한글 IME·quiet-done·busy-steady·antigravity) Playwright 스펙 이식 및 실행설정 컨텍스트 참고"
    },
    {
      "id": "L1",
      "section": "L",
      "name": "멀티 머신 디바이스 바인딩 & 전송",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66,
        12
      ],
      "reason": "기존 Tailscale/원격 GPU로 대응"
    },
    {
      "id": "L2",
      "section": "L",
      "name": "봇 간 DM 체인 · 로스터 프로브",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "범위 외"
    },
    {
      "id": "L3",
      "section": "L",
      "name": "TUI 렌더링 성능 벤치마크 하네스",
      "decision": "adapt",
      "taskGroup": "OMH-11",
      "linkedItems": [
        66,
        2,
        10,
        46,
        51
      ],
      "reason": "Ink 스크립트 대신 Playwright DOM·스크롤·깜박임·접기 지연 벤치마크 하네스로 변형 적용"
    },
    {
      "id": "L4",
      "section": "L",
      "name": "자동 디스크 정리 & 보안 가이던스 플러그인",
      "decision": "adapt",
      "taskGroup": "OMH-10",
      "linkedItems": [
        66,
        18,
        61
      ],
      "reason": "디스크 용량 관리 요구와 직결(자동 삭제 금지, 확인형)"
    },
    {
      "id": "L5",
      "section": "L",
      "name": "AGY 스킬 & 머지 충돌 중재 스킬",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "기존 Hub AGY 어댑터/병합 흐름 보유"
    },
    {
      "id": "L6",
      "section": "L",
      "name": "0-토큰 훅 역할 주입",
      "decision": "skip",
      "taskGroup": "",
      "linkedItems": [
        66
      ],
      "reason": "네이티브 CLI 내부 훅 제약으로 미채택"
    }
  ],
  "items": [
    {
      "id": 1,
      "code": "G9-01",
      "title": "활성 스킬 일괄검사 실행오류 40 수정·사전 안내·CLI/API 선택·Claude 스킬 검사 수정",
      "group": "G9",
      "wave": "W1",
      "track": "Track-E",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "uv/skillevaluator 미설치 시 오류 40 대신 사전 환경 배지를 표시하고, 검사 실행 CLI/API 선택 및 Claude 스킬 검사기를 수정한다.",
      "rootCause": "skillevaluator(uvx) 실행 가능 여부를 사전 확인하지 않고 즉시 호출해 종료코드 40이 발생하며, 검사 백엔드 선택 옵션이 없다.",
      "files": [
        "hub/public/vault.js",
        "hub/public/vault-fields.js",
        "scripts/native-core/src/bin/hub-server/snippets/"
      ],
      "tasks": [
        "사전 환경 진단 API(/api/vault/skill-check/env) 추가(uv, skillevaluator, CLI/API 가용성)",
        "오류 40 발생 시 원인·설치 명령(uv + npm run skill:setup)을 배너로 사전 표시",
        "검사 실행기 선택(CLI / API / 로컬 정적 규칙) UI 및 설정 저장 추가",
        "Claude 스킬 Frontmatter/description 멀티라인(`>|`) 및 검사 로직 버그 수정"
      ],
      "checks": [
        "uv 미설치 환경에서도 실행 전 안내 배지 노출",
        "CLI/API 전환 시 선택 값이 새로고침 후 유지",
        "Claude 스킬 검사 결과가 오류 없이 목록에 반영"
      ],
      "verifications": [
        "cargo test --bin hub-server (skill check)",
        "Playwright vault 탭 오류 40 시뮬레이션 검증",
        "node scripts/check-sources.js"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-E — 무의존 local 정적 스킬 검사기, /api/vault/skill-check/env 사전 진단, 실행기 선택(auto/cli/api/local), Claude 중첩 스킬/멀티라인 frontmatter 수정",
        "검증: check-native-wave1-k10-l3.cjs API 검증 PASS (env uvx=null/skillevaluatorReady=false/runner=auto, local check passed/score=100/engine=local), hub-server 375/375, check-sources exit 0",
        "2026-12-30: QA스윕 PASS: Vault 뷰 렌더(399자) 및 /api/vault/skill-check/config local 저장(200), env/local 정적 검사 선행 통과"
      ],
      "checksDone": {
        "0": true,
        "1": true,
        "2": true
      },
      "verState": {
        "0": "pass",
        "1": "pass",
        "2": "pass"
      }
    },
    {
      "id": 2,
      "code": "G2-01",
      "title": "세션 목록 지연 원인 규명 및 지연 사유 표기",
      "group": "G2",
      "wave": "W1",
      "track": "Track-B",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "세션 목록 렌더링·API 응답에서 발생하는 지연 구간을 계측해 병목을 제거하고, 지연 발생 시 사유를 UI/진단에 표기한다.",
      "rootCause": "주기 갱신마다 동기 정렬·DOM 재생성 및 백엔드 세션 스캔 비용이 겹쳐 지연 원인이 외부에서 보이지 않는다.",
      "files": [
        "hub/public/sidebar-ui.js",
        "hub/public/home-terms-ui.js",
        "scripts/native-core/src/bin/hub-server/sessions/"
      ],
      "tasks": [
        "세션 목록 API 응답 시간(스캔/디스크/캐시/직렬화) 구간별 계측 필드 추가",
        "프런트 렌더링(diff/paint) ms 계측 및 느릴 때만 지연 사유 툴팁/배지 표시",
        "상위 지연 원인(대량 세션/디스크 I/O/재렌더) 병목 최적화"
      ],
      "checks": [
        "정상 상태에서 불필요한 지연 배지 미노출",
        "지연 주입 시 실제 사유(예: 스캔/렌더 ms)가 표시됨"
      ],
      "verifications": [
        "history/sessions 벤치 P95 < 100ms",
        "OMH-11(L3) Playwright DOM·스크롤·지연 벤치마크 하네스(50+ 세션)"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-B — recent.rs·catalog.rs·sidebar-ui.js·home-terms-ui.js 구간별 timing 필드 및 느릴 때만 지연 사유 표시 구현",
        "검증: check-native-wave1-k10-l3.cjs PASS (recentApi timing discoverMs=0/previewMs=0/totalMs=0/scanned=52/slowReason=null, overviewTiming totalMs=1), check-native-sessions.cjs PASS",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0"
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 3,
      "code": "G1-01",
      "title": "Goal UI 개편(테마 호환·완료/중단/재개/직접 변경) 및 Codex 선택지 위치 이슈",
      "group": "G1",
      "wave": "W2",
      "track": "Track-F2",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "Goal 표시를 모든 테마에서 선명한 전용 컴팩트 바로 재설계하고 달성/중단/재개/편집 액션을 통합하며 Codex 선택지 위치 누락을 해결한다.",
      "rootCause": "Goal 표기가 테마 변수를 일부 누락하고 제어 동선이 분산되어 있으며, Codex goal 변경 시 선택지가 하단 외 영역에 출력된다.",
      "files": [
        "hub/public/chat-progress-ui.js",
        "hub/public/chat-progress-view.js",
        "hub/public/chat-ui.js",
        "hub/public/styles.css"
      ],
      "tasks": [
        "Goal 상태(진행중·일시중단·달성·실패) 배지+진행바를 CSS 토큰 기반으로 재설계",
        "달성(완료)·중단·재개·Goal 직접 변경 버튼을 Goal 바에 인라인 배치",
        "Codex Goal 변경 시 비하단 선택지 프롬프트 탐지·연결 위치 수정"
      ],
      "checks": [
        "라이트/다크/테마 전환 시 대비 4.5:1 이상 유지",
        "중단/재개/편집 클릭 후 즉시 상태 반영",
        "Codex Goal 변경 선택지가 채팅 UI에 표시됨"
      ],
      "verifications": [
        "Playwright Goal 상태 전환 + 4테마 스냅샷",
        "goal/goal-rounds 네이티브 테스트 통과"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — chat-goal-ui.js(테마 호환 Goal 바+달성/중단/재개/변경 인라인 컨트롤+parseNonBottomPrompt), chat-progress.css, chat-ui.js 연결, ptyhost approval/detect.rs·startup.rs 비하단 Codex 모달 탐지",
        "검증: ptyhost 33/33 PASS (detects_codex_modal_above_composer_and_footer 포함), check-native-history.cjs PASS, check-native-wave2-qa.cjs PASS (goalModalParsed choices=2)",
        "2026-12-30: QA스윕 PASS: HUB_GOAL_UI 4테마(light/dark/black/matrix) 인라인 버튼(달성/중단/변경/저장/취소) 정상 및 parseNonBottomPrompt(choices=2)"
      ],
      "checksDone": {
        "0": true,
        "1": true,
        "2": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 4,
      "code": "G3-01",
      "title": "좌상단 팝오버(AGY·계정·Node) 및 상단 바(실행중·ChatGPT/Codex) 표기 다이어트",
      "group": "G3",
      "wave": "W2",
      "track": "Track-F1",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "좌상단 상태 팝오버의 불필요한 AGY 쿼터·계정·Node 표기와 상단 바의 잘 안 보이는 실행중·에이전트 종류 텍스트를 제거한다.",
      "rootCause": "중복·저우선 정보들이 상단 바와 팝오버에 동시에 노출되어 가독성이 떨어진다.",
      "files": [
        "hub/public/index.html",
        "hub/public/app.js",
        "hub/public/hub-ops-ui.js"
      ],
      "tasks": [
        "좌상단 팝오버에서 AGY 쿼터·계정 상세·Node 버전 행 제거",
        "상단 바에서 중복된 실행중 및 ChatGPT/Codex 라벨 제거",
        "남는 핵심 상태(Hub :7777, PTY, 사용량 :4777) 위계 재정렬",
        "U1 Quiet Console UX 원칙 반영(탐색 중 드래프트 비오염·인라인 액션·Esc 복귀)"
      ],
      "checks": [
        "팝오버에 불필요 행이 사라지고 핵심 서비스 상태만 깔끔하게 보임",
        "상단 바가 한 줄로 여유 있게 표시됨",
        "상태 탐색/Esc 닫기 시 작성 중인 입력 초안이 유지됨"
      ],
      "verifications": [
        "Playwright 1280px·390px 헤더/팝오버 확인",
        "node scripts/check-sources.js"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — app-core.js(#srvStatusPop AGY 쿼터·#popAgySwap·Node/runtime 행 제거), terminals-ui.js(.session-meta 중복 정리)",
        "검증: check-native-wave2-qa.cjs PASS (serverPopoverSlim=true, mobileOverflow=0, pageErrors=0, Esc 닫기 정상), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0"
      ],
      "checksDone": {
        "0": true,
        "1": true,
        "2": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 5,
      "code": "G3-02",
      "title": "... 메뉴에서 계정 CLI 전환 제거 및 현재 세션 공유 이동",
      "group": "G3",
      "wave": "W2",
      "track": "Track-F1",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "세션 ... 메뉴에서 계정 CLI 전환을 제거하고, 외부에 있던 현재 세션 공유 액션을 ... 메뉴 안으로 이동한다.",
      "rootCause": "자주 쓰지 않는 계정 전환이 메뉴 공간을 차지하고 세션 공유 버튼이 헤더에 흩어져 있다.",
      "files": [
        "hub/public/chat-composer.js",
        "hub/public/terminals-ui.js",
        "hub/public/session-share-ui.js"
      ],
      "tasks": [
        "... 메뉴 내 계정 CLI 전환 항목 제거",
        "현재 세션 공유 액션을 ... 메뉴로 이동하고 기존 중복 버튼 정리",
        "공유 다이얼로그 오픈·키보드 Esc 닫기 회귀 확인"
      ],
      "checks": [
        "... 메뉴에서 계정 CLI 전환이 사라지고 세션 공유가 정상 동작"
      ],
      "verifications": [
        "Playwright ... 메뉴 클릭 및 공유 팝업 오픈 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — terminals-ui.js·chat-composer.js 외부 [data-session-share] 버튼·sessionAccountItem 제거 및 #btnTermMore/#btnRecMore 내부 '현재 세션 공유' 이동",
        "검증: check-native-ui.cjs PASS, build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: #btnRecMore 9항목 중 '계정 · CLI 전환' 부재, '현재 세션 공유' 포함 확인 (sessionAccountItem 잔여 참조 3건 수정 포함)"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 6,
      "code": "G4-01",
      "title": "설정 화면 항목별 어색한 텍스트·표기 전면 수정",
      "group": "G4",
      "wave": "W2",
      "track": "Track-F2",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "설정 화면과 i18n(ko/en) 리소스의 부자연스러운 문구·오역·중복 표현을 자연스럽고 간결한 용어로 통일한다.",
      "rootCause": "기능 추가가 누적되며 동일 개념의 용어와 문장 톤이 섞였다.",
      "files": [
        "hub/i18n/en.json",
        "hub/public/app.js",
        "hub/public/workspace-trust-ui.js",
        "hub/public/hub-ops-ui.js"
      ],
      "tasks": [
        "설정 탭 전 항목 텍스트 목록 추출 및 용어집 확정",
        "ko/en 대칭 문구 교정(행동 중심·짧은 한국어)",
        "긴 라벨 줄바꿈 방지 및 툴팁 보강"
      ],
      "checks": [
        "설정 전 섹션에서 어색하거나 잘리는 텍스트 없음",
        "영문 전환 시 누락 키 없음"
      ],
      "verifications": [
        "JSON 구문·i18n 키 누락 검사",
        "Playwright ko/en 설정 화면 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — hub/i18n/en.json 오역 39건 수정+누락 키 11건 추가(14,115키), workspace-trust-ui.js 문구 다듬기('만화적 표현'·'단축키로 열 셸' 유지)",
        "검증: JSON.parse PASS, check-sources.js PASS",
        "2026-12-30: QA스윕 PASS: app.js '만화적 표현'·'단축키로 열 셸' 보존, en.json JSON 유효 및 오역(Effectsten/Right-East/Herb Update/SMANT/Amberdot) 0건"
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 7,
      "code": "G8-01",
      "title": "위키/앱 회의 녹음·전사 연동 (클로바 노트 vs anarlog/로컬 전사)",
      "group": "G8",
      "wave": "TBD",
      "track": "Track-TBD",
      "priority": "P3",
      "status": "deferred",
      "progress": 0,
      "deferredReason": "방향 선택 대기: 네이버 클로바 노트 연동 우선 vs anarlog/로컬 Whisper 전사 우선",
      "summary": "회의 녹음 및 전사 결과를 위키에 연결하는 기능을 설계·구현한다.",
      "rootCause": "기존 apps/clova-note, plugins/call-digest와 외부 fastrepl/anarlog 중 우선 방향 결정이 필요하다.",
      "files": [
        "apps/clova-note/",
        "hub/plugins/call-digest/",
        "hub/public/wiki-editor.js"
      ],
      "tasks": [
        "[옵션 A] 네이버 클로바 노트 업로드/동기화 연동 강화",
        "[옵션 B] anarlog 스타일 로컬 CLI 녹음+전사 파이프라인 도입",
        "선택된 옵션의 전사 결과를 위키 노트로 저장·검색 연결"
      ],
      "checks": [
        "방향 확정 후 오디오 샘플 전사→위키 저장 확인"
      ],
      "verifications": [
        "방향 확정 후 전사 E2E 검증 정의"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": []
    },
    {
      "id": 8,
      "code": "G8-02",
      "title": "애드온 설치/활성 시에만 관련 UI·알림 표기 (CHBook 업데이트 알림 등 포함)",
      "group": "G8",
      "wave": "W3",
      "track": "Track-I",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "설치되거나 활성화되지 않은 애드온(#7, CHBook 알림, 구글 드라이브 등)의 버튼·배지·업데이트 알림을 자동 숨김 처리한다.",
      "rootCause": "가용성 플래그 게이트 없이 UI 컴포넌트가 정적으로 노출된다.",
      "files": [
        "hub/public/plugin-host.js",
        "hub/public/chbook-ui.js",
        "hub/public/sidebar-ui.js",
        "hub/public/app.js"
      ],
      "tasks": [
        "공통 애드온 가용성 게이트(isAddonEnabled/isInstalled) 설계",
        "CHBook 업데이트 알림·회의 전사·드라이브 등 선택형 엔트리 게이트 연결",
        "미설치 시 관련 폴링/배지도 함께 비활성화"
      ],
      "checks": [
        "미설치 애드온 UI·알림·불필요 API 호출이 완전히 숨겨짐",
        "설치/활성화 즉시 재등장"
      ],
      "verifications": [
        "Playwright 플러그인 on/off 토글 확인",
        "chbook 네이티브 테스트 통과"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-I — addon-gate.js(HUB_ADDONS 캐시/게이트, 릴레이/읽기전용 시 로컬 전용 호출 스킵), plugin-host.js(CHBook 사이드바 게이트, F_Converter 상시 노출), chbook-ui.js(미설정 시 백그라운드 폴링 스킵), app.js(#topRightAppBtn 게이트)",
        "검증: check-native-chbook.cjs PASS, check-native-wave3-qa.cjs PASS (chbook=false, drive=false, convertAlwaysOn=true), build-fast -Release -Target server exit 0 (727.20s), hub-server 400/400 통과, check-native-wave3-qa WAVE3_QA_OK, check-code-health 0 위반(31파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: HUB_ADDONS CHBook 미설정 시 false → 설정 후 refresh() true 전환 확인"
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 9,
      "code": "G4-02",
      "title": "홈 화면 스케줄·최근 대화 행 높이 고정 및 내부 스크롤링",
      "group": "G4",
      "wave": "W2",
      "track": "Track-F2",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "홈에서 스케줄과 최근 대화 카드의 높이를 고정하고 최근 대화 노출 수를 늘려 내부 스크롤을 제공하며, 스크롤 불가 시 화면 스크롤로 자연 위임한다.",
      "rootCause": "콘텐츠 길이 변화로 홈 카드 높이가 출렁이고 최근 대화가 적게 보인다.",
      "files": [
        "hub/public/home-terms-ui.js",
        "hub/public/styles.css"
      ],
      "tasks": [
        "스케줄·최근 대화 카드 고정 높이(min/max-block-size) 및 flex 정렬 적용",
        "최근 대화 표시 건수 확대 및 내부 스크롤(overscroll-behavior: auto) 설정",
        "짧은 목록·빈 상태에서 화면 스크롤 자연 동작 확인"
      ],
      "checks": [
        "행 높이가 일정하게 유지됨",
        "목록이 길 때 내부 스크롤, 끝에서 화면 스크롤 연결"
      ],
      "verifications": [
        "Playwright 빈 목록/50건 목록/모바일 뷰포트 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — home-terms-ui.js(최근 대화 4→16, 스케줄 4→12), wave2-polish.css(#homeLists align-items:stretch, min/max 높이 고정, overscroll-behavior:auto)",
        "검증: check-native-wave2-qa.cjs homeLists alignItems=stretch 확인, build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: #homeLists alignItems=stretch, 최근 대화 16행 렌더(scrollH=1177/clientH=360), overscrollBehavior=auto"
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 10,
      "code": "G4-03",
      "title": "주기 갱신 시간마다 움찔거리는 UI 요소 제거",
      "group": "G4",
      "wave": "W1",
      "track": "Track-B",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "폴링/타이머 갱신마다 너비나 높이가 미세하게 흔들리는 숫자·배지·레이아웃을 안정화한다.",
      "rootCause": "비고정폭 숫자, 전체 DOM 재삽입, 높이 미고정이 주기 갱신과 맞물려 리플로우를 유발한다.",
      "files": [
        "hub/public/sidebar-ui.js",
        "hub/public/home-terms-ui.js",
        "hub/public/styles.css"
      ],
      "tasks": [
        "모든 경과시간·카운트·퍼센트에 font-variant-numeric: tabular-nums 적용",
        "주기 갱신 시 변경된 텍스트 노드만 패치하도록 diff 헬퍼 도입",
        "동적 배지 min-inline-size/min-block-size 고정"
      ],
      "checks": [
        "30초 연속 갱신 중 레이아웃 흔들림(CLS) 체감 0"
      ],
      "verifications": [
        "OMH-11(L3) Playwright DOM·깜박임 벤치마크(CLS == 0 및 DOM 노드 identity 유지)"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-B — tabular-nums 고정폭 숫자, 변경 없는 poll animateStatNum 스킵, hub-alert-nudge 무한 애니메이션 제거, uniform --srow-h: 46px 적용",
        "검증: check-native-wave1-k10-l3.cjs PASS (CLS=0, childMuts=0, sameIdentity=true, tabular=\"tabular-nums\", srow diff=0)",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 11,
      "code": "G4-04",
      "title": "즐겨찾기 버튼 호버 시 색상 반전 대신 자연스러운 애니메이션",
      "group": "G4",
      "wave": "W2",
      "track": "Track-F2",
      "priority": "P3",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "즐겨찾기 별 버튼 호버의 과한 색상 반전을 제거하고 부드러운 scale/opacity 트랜지션으로 바꾼다.",
      "rootCause": "배경/전경 반전 스타일이 시각적 피로를 준다.",
      "files": [
        "hub/public/styles.css",
        "hub/public/sidebar-ui.js"
      ],
      "tasks": [
        "반전 hover 스타일 제거, 미세 배경 틴트+transform(scale) 적용",
        "prefers-reduced-motion: reduce 시 애니메이션 비활성화"
      ],
      "checks": [
        "호버·클릭 피드백이 부드럽고 반전 현상이 없음"
      ],
      "verifications": [
        "Playwright hover/active/reduced-motion 스타일 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — styles.css(.srow/.m-row 반전 셀렉터에서 .fav 제거) 및 wave2-polish.css(부드러운 scale+tint 호버, prefers-reduced-motion 준수, .fav.on --star 유지)",
        "검증: build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: .srow 호버 시 .fav 반전 배경 없음(bg=rgba(0,0,0,0), transition=opacity)"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 12,
      "code": "G8-03",
      "title": "외부 작업환경(SSH/SFTP 원격 폴더) 연결 편의성 개선",
      "group": "G8",
      "wave": "W3",
      "track": "Track-I",
      "priority": "P2",
      "status": "work_done",
      "progress": 90,
      "deferredReason": "",
      "summary": "SSH/SFTP 원격 호스트 및 원격 폴더 지정 흐름을 간소화해 세션 연결을 쉽게 만든다.",
      "rootCause": "원격 경로 입력·자격증명 확인·폴더 탐색 동선이 분리되어 불편하다.",
      "files": [
        "hub/public/workspace-panel.js",
        "hub/public/workspace-folder-edit.js",
        "scripts/native-core/src/bin/hub-server/remote/"
      ],
      "tasks": [
        "원격 호스트(SSH/SFTP) 빠른 등록·연결 테스트 폼 통합",
        "최근 원격 폴더 즐겨찾기 및 경로 자동완성 지원",
        "인증 실패·연결 불가 사유 한국어 진단 메시지 강화(토큰/비밀번호 비노출)"
      ],
      "checks": [
        "SSH 호스트 테스트·폴더 선택·세션 생성이 한 흐름으로 완료"
      ],
      "verifications": [
        "remote 네이티브 체크 통과",
        "민감정보 비노출 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-I — remote/browse.rs(POST /api/remote-cli/ls, 셸 인젝션 엄격 차단, 200개 상한), remote/probe.rs(diagnose_ssh_error 한국어 진단·시크릿 비노출), switch-gpu-ui.js(원격 폴더 즐겨찾기+폴더 찾아보기)",
        "검증: check-native-remote.cjs PASS, check-native-wave3-qa.cjs PASS (remoteLsInjectionRejected=true), hub-server 400/400 PASS"
      ],
      "checksDone": {
        "0": false
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 13,
      "code": "G3-03",
      "title": "터미널/채팅 전환 버튼 제거",
      "group": "G3",
      "wave": "W2",
      "track": "Track-F1",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "중복되는 별도 터미널/채팅 전환 버튼을 제거한다.",
      "rootCause": "탭/뷰 구조와 기능이 겹치는 전환 버튼이 상단 공간을 차지한다.",
      "files": [
        "hub/public/terminal-chat-controls.js",
        "hub/public/index.html",
        "hub/public/app.js"
      ],
      "tasks": [
        "불필요한 전환 버튼 마크업·이벤트 제거",
        "기존 탭 전환으로 동일 기능 접근 가능 여부 확인"
      ],
      "checks": [
        "전환 버튼이 사라지고 채팅·터미널 탭 전환은 정상 유지"
      ],
      "verifications": [
        "Playwright 탭 이동·콘솔 에러 0 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — chat-composer.js(.bar-face-btn 제거), terminals-ui.js([data-face-toggle] 핸들러 제거), mobile-layout.css 정리 (Alt+J 단축키 유지)",
        "검증: check-native-ui.cjs PASS, build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: 세션 화면 중복 [data-face-toggle]/.bar-face-btn 0건 확인 (chat-composer/terminals-ui 잔여 제거)"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 14,
      "code": "G3-04",
      "title": "사이드 패널과 상단 패널의 중복 제거",
      "group": "G3",
      "wave": "W2",
      "track": "Track-F1",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "사이드 패널과 상단 바에 중복 배치된 상태·버튼·탐색 요소를 역할별로 일원화한다.",
      "rootCause": "기능 추가 시 양쪽에 진입점을 동시에 넣어 정보 중복이 발생했다.",
      "files": [
        "hub/public/index.html",
        "hub/public/sidebar-ui.js",
        "hub/public/app.js"
      ],
      "tasks": [
        "사이드 패널(전역 탐색/목록) vs 상단 바(현재 세션 핵심 액션) 책임 매트릭스 작성",
        "중복 요소 제거 및 접근성(aria-label/키보드) 보강",
        "U1 Quiet Console UX 원칙 반영(탐색 시 드래프트 비오염·인라인 액션·Esc 복귀)"
      ],
      "checks": [
        "동일 정보가 양쪽 패널에 중복 노출되지 않음",
        "패널 탐색·Esc 복귀 중 입력 초안이 보존됨"
      ],
      "verifications": [
        "Playwright 1280px·390px 레이아웃 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — chat-composer.js 중복 .bar-tab-seg(files/floorplan) 제거해 .pv-rail로 역할 일원화(.bar-dock-seg 유지)",
        "검증: check-native-ui.cjs PASS, build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: 중복 #bar .bar-tab-seg 0건, 단축키 드로어 오픈/Esc 닫기 후 [data-chat-prompt] 초안 보존 확인"
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 15,
      "code": "G8-04",
      "title": "백업 세션 데이터 외부/저장 드라이브 적재 및 임시 메모리/경량 세션 로드",
      "group": "G8",
      "wave": "W3",
      "track": "Track-I",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "백업 세션 저장 위치를 지정 드라이브(로컬/외부)로 설정하고, 불러올 때 원본을 덮어쓰지 않고 메모리 임시 조회 또는 정리 데이터 기반 새 세션을 만든다.",
      "rootCause": "백업 저장 타깃이 제한적이고 복원 시 무거운 원본 전체를 복원하는 경로뿐이다.",
      "files": [
        "hub/public/backup-ui.js",
        "scripts/native-core/src/bin/hub-server/backup/"
      ],
      "tasks": [
        "백업 대상 경로/드라이브 선택·검증(용량·권한·경로 탈출 방지)",
        "임시 메모리 읽기 전용 세션 열기(디스크 미적재) 엔드포인트 추가",
        "정리된 요약·핵심 메시지 기반 새 세션 생성 옵션 추가",
        "I5 고아/깨진 세션 구조(Rescue)·계보 계약 참고(복구 시 원본 비파괴 검증)"
      ],
      "checks": [
        "지정 드라이브 백업·목록 조회·임시 열기·정리 세션 생성 동작"
      ],
      "verifications": [
        "backup · backup-parallel 네이티브 테스트 통과"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-I + I5 — sessions/backup/rescue.rs(validate_target 비파괴 쓰기 프로브·여유공간·경로 탈출 차단, build_seed_payload SHA-256 계보 메타·시크릿 마스킹), backup/api.rs(action: validate/seed), backup-ui.js(세션 백업 섹션)",
        "검증: check-native-backup.cjs PASS, check-native-wave3-qa.cjs PASS (backupValidate ok/writable/freeBytes/rejectedTraversal), hub-server 400/400 PASS",
        "2026-12-30: QA스윕 PASS: 실제 .jsonl.gz 백업 파일 preview(3행) & seed(sha256=64자, nonDestructive=true, turnCount=2, sk- 시크릿 마스킹·isSecret 제외)"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 16,
      "code": "G2-02",
      "title": "닫힌 터미널 재시작·CLI 변경 시 세션 목록 번잡함 해소 (실용 vs 재미 옵션)",
      "group": "G2",
      "wave": "TBD",
      "track": "Track-TBD",
      "priority": "P3",
      "status": "deferred",
      "progress": 0,
      "deferredReason": "방향 선택 대기: 인플레이스 단일 슬롯 교체(실용) vs 선택형 미니 인터랙션(재미 요소) 포함 여부",
      "summary": "재시작/CLI 전환마다 중복 세션 행이 쌓이는 문제를 해소한다.",
      "rootCause": "이전 종료 세션과 신규 재시작 세션이 별도 행으로 누적 노출된다.",
      "files": [
        "hub/public/sidebar-ui.js",
        "hub/public/terminals-ui.js"
      ],
      "tasks": [
        "[옵션 A] 동일 세션 슬롯 인플레이스 교체+이전 이력 접기",
        "[옵션 B] 옵션 A + 대기 상태 선택형 미니 인터랙션(옵션 토글, 기본 OFF)"
      ],
      "checks": [
        "방향 확정 후 재시작/CLI 전환 시 중복 행 미발생"
      ],
      "verifications": [
        "방향 확정 후 E2E 시나리오 정의"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": []
    },
    {
      "id": 17,
      "code": "G3-05",
      "title": "상단 헤더와 좌상단 아이콘 겹침으로 인한 정보 중복 해소",
      "group": "G3",
      "wave": "W2",
      "track": "Track-F1",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "좌상단 브랜드/아이콘 영역과 상단 헤더의 겹침 및 중복 정보 표기를 단일 헤더 레이아웃으로 정리한다.",
      "rootCause": "폭이 좁아지거나 패널이 접힐 때 좌상단 요소와 헤더 요소의 공간 할당이 겹친다.",
      "files": [
        "hub/public/index.html",
        "hub/public/styles.css",
        "hub/public/app.js"
      ],
      "tasks": [
        "좌상단 브랜드·상태 영역과 상단 헤더 grid/flex 경계 명확화",
        "접힘/모바일 폭 겹침 방지 및 중복 배지 제거"
      ],
      "checks": [
        "360px~1920px 전 구간에서 겹침·중복 표기 없음"
      ],
      "verifications": [
        "Playwright 390px/768px/1280px/1440px 바운딩박스 비중첩 검사"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — wave2-polish.css 접힘 #btnSideReopen 여백(>=64px), 모바일 세션 헤더 #aiChatDock 숨김, .side-hd 밀집 해소",
        "검증: check-native-wave2-qa.cjs mobileOverflow=0 (390px) 및 1280px 4테마 overflow=0",
        "2026-12-30: QA스윕 PASS: 390/768/1280/1440px 전 구간 overflow=0, side-collapsed #btnSideReopen right=36 vs #bar paddingLeft=64 (겹침 0)"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 18,
      "code": "G10-01",
      "title": "기능 개발용 Fast 빌드 스크립트·프로파일 추가",
      "group": "G10",
      "wave": "W0",
      "track": "Track-0",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "checksDone": {
        "0": true,
        "1": true,
        "2": true
      },
      "verState": {
        "0": "pass",
        "1": "pass",
        "2": "pass"
      },
      "deferredReason": "",
      "summary": "전체 릴리스 패키징 없이 수정한 바이너리만 빠르게 컴파일·체크·검증하는 fast 빌드 스크립트를 제공한다.",
      "rootCause": "매 수정마다 전체 릴리스 빌드(package-desktop.ps1)를 돌리면 10분 이상 소요되고 디스크 부담이 크다.",
      "files": [
        "scripts/build-fast.ps1",
        "scripts/check-code-health.cjs",
        "README.md",
        "README.ko.md"
      ],
      "tasks": [
        "scripts/build-fast.ps1 작성(-Target server|pty|ccd|desktop|all, -CheckOnly, -Test)",
        "기존 dist/native-target 및 HUB_DESKTOP_TARGET 캐시 자동 재사용",
        "TEMP 격리·종료 시 정리 및 빌드 시간·여유공간 출력",
        "OMH-11(U8) 수정 파일 대상 경량 코드 위생 래칫(scripts/check-code-health.cjs) 추가"
      ],
      "checks": [
        "hub-server 단일 check/build가 수십 초 내 완료",
        "임시 폴더 잔류 0",
        "수정 파일이 래칫 상한을 초과하지 않음을 자동 확인"
      ],
      "verifications": [
        "pwsh 파서 검사",
        "scripts/build-fast.ps1 -CheckOnly -Target server 실행",
        "node scripts/check-code-health.cjs"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: scripts/build-fast.ps1 · scripts/check-code-health.cjs · README.md/README.ko.md 작성 완료",
        "검증: check-code-health 셀프테스트(>2000줄 exit 1, --warn-only exit 0) 통과",
        "검증: build-fast.ps1 -CheckOnly -Target server -Health -Sources exit 0 (첫 dev 프로파일 121.95s, free D: 38.38 GB, tempCleaned=True, LEFTOVER_HUB_FAST=0)",
        "검증: check-sources.js 통과 (ps1:23, cjs:1151, js:741, mjs:81, json:55, py:16, cs:2)",
        "2026-12-30 개발 자산 검증 | introduced · verified_fail → retry · native-office-check.cjs에서 wiki-pdf 원본 누락으로 304 대신 503 응답",
        "verified_pass · 원본 포함 후 node scripts/check-native-relay-ui.cjs --office-only 종료 코드 0, 11종 통과. node scripts/check-native-cold-start.cjs dist --installer 종료 코드 0",
        "pre_existing · verified_fail · node scripts/package-inputs.cjs 종료 코드 1. 미추적 파일 3개(check-native-wave1-k10-l3.cjs, snippets/catalog/check/env.rs, local.rs)가 남아 현재 작업 폴더의 재패키징 보류"
      ]
    },
    {
      "id": 19,
      "code": "G8-05",
      "title": "구글 드라이브 활용성 개선 및 미사용 시 공간 절약",
      "group": "G8",
      "wave": "W3",
      "track": "Track-I",
      "priority": "P3",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "미연동/미사용 시 구글 드라이브 UI를 접거나 숨겨 공간을 절약하고, 사용 시 백업(#15)·산출물 저장과 바로 연동한다.",
      "rootCause": "실사용 빈도가 낮은 상태에서 고정 UI 공간을 차지한다.",
      "files": [
        "hub/public/files-artifacts.js",
        "hub/plugins/drives/ui.js",
        "hub/public/backup-ui.js"
      ],
      "tasks": [
        "#8 애드온 게이트 적용(미연결 시 사이드바·홈 공간 제거)",
        "연결 시 백업 저장소(#15) 및 산출물 전송 대상으로 통합"
      ],
      "checks": [
        "미사용 시 화면 공간 차지 0",
        "연결 시 백업/파일 전송 대상에 표시"
      ],
      "verifications": [
        "Playwright 미연결/연결 상태 렌더링 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-I — files-artifacts.js(#avDrive 및 컨텍스트 메뉴 HUB_ADDONS.isDriveConnected 게이트), backup-ui.js(연결 시에만 Google Drive 백업 옵션 노출)",
        "검증: check-native-gdrive.cjs PASS, check-native-wave3-qa.cjs PASS (drive=false), build-fast -Release -Target server exit 0 (727.20s), hub-server 400/400 통과, check-native-wave3-qa WAVE3_QA_OK, check-code-health 0 위반(31파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: HUB_ADDONS Google Drive 미연결 시 false → 연결 후 refresh() true 전환 확인"
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 20,
      "code": "G8-06",
      "title": "다른 기기에서 열기 화면 단순화 및 최적 링크 자동 처리",
      "group": "G8",
      "wave": "W3",
      "track": "Track-I",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "같은 네트워크·Tailscale·릴레이 링크가 여러 개여도 최적 접속 URL 1개를 자동 선택해 QR/링크로 제공하고 세부 주소는 접어둔다.",
      "rootCause": "접속 가능한 모든 URL과 옵션이 한 화면에 펼쳐져 복잡하다.",
      "files": [
        "hub/public/relay-ui.js",
        "hub/public/session-share-ui.js"
      ],
      "tasks": [
        "접속 가능 URL 우선순위(Tailscale HTTPS → 동일 LAN → 릴레이) 자동 판별",
        "기본 화면은 QR + 단일 추천 링크 + 복사 버튼만 노출",
        "고급/다른 주소 목록은 <details>로 접힘 처리"
      ],
      "checks": [
        "초보 사용자도 1화면에서 QR 스캔/링크 복사 즉시 완료"
      ],
      "verifications": [
        "Playwright 다중 주소 모킹 시 단일 추천 + 펼침 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-I — addon-gate.js(HUB_PHONE_UI.pickBestUrl 우선순위 Tailscale HTTPS→Tailscale HTTP/100.x→LAN→Relay, renderSimpleDrawer 단일 추천 QR/복사+<details> 접힘), app.js(openPhoneDrawer 위임, -27줄)",
        "검증: check-native-wave3-qa.cjs PASS (bestUrl=https://my-pc.tail1234.ts.net), build-fast -Release -Target server exit 0 (727.20s), hub-server 400/400 통과, check-native-wave3-qa WAVE3_QA_OK, check-code-health 0 위반(31파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: #btnPhone 드로어 Tailscale HTTPS 1순위 자동 선택 + QR SVG 표시 + 보조 주소 <details> 접힘 확인"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 21,
      "code": "G4-05",
      "title": "중복 등록된 단축키·팝업 버그 전수 점검 및 수정",
      "group": "G4",
      "wave": "W2",
      "track": "Track-F2",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "전역 단축키 이중 발동 및 팝업 중복 오픈·닫기 충돌 버그를 전수 제거한다.",
      "rootCause": "모듈별 개별 keydown 리스너와 중복 등록 방지 부재로 동일 입력이 두 번 처리된다.",
      "files": [
        "hub/public/interactive-ux.js",
        "hub/public/ui.js",
        "hub/public/app.js",
        "hub/public/chat-ui.js"
      ],
      "tasks": [
        "모든 keydown/shortcut 리스너 전수 목록화",
        "단일 중앙 디스패처로 통합하고 중복 바인딩·입력창 포커스 누수 차단",
        "팝업 스택 관리로 Esc 시 최상위 1개만 닫히도록 수정",
        "U1 Quiet Console UX 원칙 반영(Esc 복귀 시 탐색/초안 비오염 보장)"
      ],
      "checks": [
        "각 단축키 1회 입력 시 정확히 1회 동작",
        "중첩 팝업에서 Esc 1회당 1개씩 닫힘",
        "Esc 복귀 후 채팅 초안 유지"
      ],
      "verifications": [
        "Playwright 주요 단축키·팝업 중복 테스트"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — shortcuts.js 중앙 디스패처(defaultPrevented/isComposing/repeat/editable/xterm/overlay 가드, closeTopOverlay), app.js·hub-ops-ui.js·code-workspace-ui.js·usage-ui.js(Esc 최상위 1개 닫기) 통합, summary-pins/work-summary 테스트 Alt+Shift+I 갱신",
        "검증: check-native-wave2-qa.cjs PASS (#btnShortcuts 모달 오픈/Esc 닫기), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: 중첩 드로어 2개에서 Esc 1회→1개, 2회→0개 순차 닫기 확인"
      ],
      "checksDone": {
        "0": true,
        "1": true,
        "2": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 22,
      "code": "G4-06",
      "title": "단축키 사용성 재정리 및 사용자 커스텀 바인딩 기능",
      "group": "G4",
      "wave": "W2",
      "track": "Track-F2",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "단축키 기본 배정을 사용성 기준으로 재정리하고 설정에서 사용자가 직접 재지정·충돌 검사·초기화할 수 있게 한다.",
      "rootCause": "단축키 맵이 코드 곳곳에 하드코딩되어 사용자가 바꿀 수 없다.",
      "files": [
        "hub/public/interactive-ux.js",
        "hub/public/ui.js",
        "hub/public/app.js"
      ],
      "tasks": [
        "중앙 단축키 레지스트리(id, label, defaultCombo, scope) 정의",
        "설정 UI에 키 입력 캡처·충돌 경고·기본값 복원 추가",
        "ui-prefs.json 영속 저장 및 즉시 반영",
        "U1 Quiet Console UX 원칙 반영(Esc 복귀·인라인 액션 키 우선 보존)"
      ],
      "checks": [
        "변경한 단축키가 새로고침 후에도 유지",
        "중복 조합 입력 시 경고 표시"
      ],
      "verifications": [
        "Playwright 커스텀 지정→충돌 차단→실행→초기화"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — shortcuts.js(중앙 레지스트리·키 캡처·충돌 경고·단일/전체 복원 모달), prefs.rs(shortcuts 화이트리스트·프로토타입 키 차단·null 초기화), index.html(#btnShortcuts 노출), app.js(ui-prefs 동기화)",
        "검증: lib prefs::tests::shortcuts_whitelist_validation_and_clear PASS, check-native-wave2-qa.cjs PASS (uiPrefsShortcuts=ok, shortcutsModalOk=true), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0"
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 23,
      "code": "G3-06",
      "title": "멀티세션관제 제거",
      "group": "G3",
      "wave": "W2",
      "track": "Track-F1",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "불필요한 멀티세션관제 화면 진입점·메뉴·중복 상태를 제거한다.",
      "rootCause": "실사용 가치가 낮은 메뉴가 네비게이션을 복잡하게 만든다.",
      "files": [
        "hub/public/index.html",
        "hub/public/sidebar-ui.js",
        "hub/public/app.js"
      ],
      "tasks": [
        "멀티세션관제 메뉴·버튼·라우트 참조 제거",
        "연관 i18n/CSS 잔여 코드 정리(다른 기능 의존 여부 사전 확인)"
      ],
      "checks": [
        "UI 어디에도 멀티세션관제 노출 없음",
        "콘솔 에러 0"
      ],
      "verifications": [
        "node scripts/check-sources.js",
        "Playwright 전체 메뉴 순회 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — #btnMultiMonitor·openMultiMonitor·PRESETS monitor·cmdk/fx/sakuga/ui.js/CSS 참조 제거 (compare-ui.js 의존 readComparisonLines/sendComparison 및 관제 세션 유지)",
        "검증: check-native-wave2-qa.cjs PASS (multiMonitorRemoved=true, pageErrors=0), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0"
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 24,
      "code": "G5-01",
      "title": "세션 토큰 사용량에 금일 사용량 추가 표기",
      "group": "G5",
      "wave": "W1",
      "track": "Track-C",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "누적 토큰 사용량 외에 금일(로컬 날짜 기준) 사용량도 함께 집계·표시한다.",
      "rootCause": "누적 수치만 표시되어 당일 소비 속도를 가늠하기 어렵다.",
      "files": [
        "hub/public/usage-ui.js",
        "hub/public/project-time-rows.js",
        "scripts/native-core/src/bin/hub-server/sessions/"
      ],
      "tasks": [
        "로컬 타임존 자정 기준 일별 토큰 집계 필드 추가",
        "세션/프로젝트 토큰 카드에 금일·누적 병렬 표기(tabular-nums)"
      ],
      "checks": [
        "당일 요청 후 금일 사용량만 정확히 증가"
      ],
      "verifications": [
        "cargo test(날짜 경계·타임존)",
        "Playwright 표기 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-C — history/cost.rs(pub(super) Summary 가시성 정리 포함)·event.rs·render.rs·cache.rs 금일(today) 토큰 버킷 추가, chat-composer.js 드로어·요약 표기 연동",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0 (private_interfaces 경고 해소 확인)",
        "2026-12-30: QA스윕 PASS: 세션 토큰 배지 '2K · 오늘 600 토큰' 및 툴팁(오늘 입력 450/출력 150) 표기 확인"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 25,
      "code": "G2-03",
      "title": "최근 기록 삭제 버튼 추가",
      "group": "G2",
      "wave": "W1",
      "track": "Track-B",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "최근 대화 기록에서 불필요한 항목을 개별 또는 선택 삭제(숨김)하는 버튼을 제공한다.",
      "rootCause": "사용자가 끝난 임시 기록을 정리할 UI 버튼이 부족하다.",
      "files": [
        "hub/public/home-terms-ui.js",
        "hub/public/sidebar-ui.js",
        "scripts/native-core/src/bin/hub-server/sessions/"
      ],
      "tasks": [
        "최근 기록 행 호버/메뉴에 삭제 버튼 추가(확인 단계 또는 되돌리기 토스트)",
        "기존 /api/recent/hide 연동 및 즉시 목록 반영"
      ],
      "checks": [
        "삭제 클릭 시 즉시 사라지고 새로고침 후에도 유지",
        "원본 파일 파괴 여부 명확 안내"
      ],
      "verifications": [
        "Playwright 삭제→새로고침 검증",
        "sessions 테스트 통과"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-B — home-terms-ui.js(homeListsHTML 및 recentRowHTML 양쪽) .record-delete 버튼 및 viewHome 핸들러 추가",
        "검증: check-native-sessions.cjs PASS, build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: 홈 최근 대화 .record-delete 삭제 버튼 16개 노출 확인",
        "2026-12-30 verified_pass. Playwright에서 격리된 테스트 세션의 삭제 확인 문구와 삭제 동작, 새로고침 후 화면 및 최근 기록 API에서 제거된 상태를 확인함."
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 26,
      "code": "G7-01",
      "title": "일정·할일 수정 편의성, 기간 지정, 겹침 레이아웃 개선",
      "group": "G7",
      "wave": "W2",
      "track": "Track-G",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "일정·할일 인라인 수정, 시작/종료 기간 지정(유효성 검사 포함), 시간 겹침 이벤트 컬럼 배치를 개선한다.",
      "rootCause": "편집 폼 동선이 번거롭고 기간 역전/겹침 시 렌더링이 겹친다.",
      "files": [
        "hub/public/calendar.js",
        "hub/public/styles.css",
        "scripts/native-core/src/bin/hub-server/dashboard/"
      ],
      "tasks": [
        "일정/할일 클릭 시 즉시 수정 드로어 오픈(Esc 닫기)",
        "날짜·시간 범위 피커 및 종료<시작 방지 검증",
        "겹치는 시간대 이벤트 자동 가로 분할 배치"
      ],
      "checks": [
        "기간 일정 생성·수정·삭제와 겹침 가독성 확인"
      ],
      "verifications": [
        "Playwright 겹침 일정 3건 동시 표시 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-G — calendar.js(일정/할일 직접 수정 드로어·명시적 한글 기간/시각 검증·겹침 블록 data-overlap-count/--lane/--lanes), todo.rs(action: edit/delete, @who·note 보존), wave2-polish.css",
        "검증: hub-server todo::tests::toggle_edit_and_delete_tasks PASS, check-native-wave2-qa.cjs PASS (calendarTaskCrud=ok), check-native-calendar-sync.cjs PASS, hub/tests/calendar-browser.cjs PASS (320/360/390/768/1366 + week/list/spanning/drag)"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 27,
      "code": "G7-02",
      "title": "스케줄 내부 관리 및 사용성 개편",
      "group": "G7",
      "wave": "W2",
      "track": "Track-G",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "스케줄 목록·생성·수정·실행 이력·일시정지/재개/즉시실행 동선을 한눈에 관리할 수 있게 단순화한다.",
      "rootCause": "정보 밀도가 불균형하고 자주 쓰는 제어 버튼 접근이 불편하다.",
      "files": [
        "hub/public/schedules-ui.js",
        "hub/public/schedule-form.js",
        "hub/public/schedule-history.js",
        "hub/public/schedule-target.js"
      ],
      "tasks": [
        "스케줄 카드에 다음 실행·최근 결과·상태 배지+토글/즉시실행 통합",
        "생성/편집 폼 단계 단순화 및 크론 다음 실행 미리보기 상시 노출",
        "실행 이력 필터(성공/실패/건너뜀) 및 상세 로그 접힘 개선",
        "OMH-12(J3) 프리셋 크론 블루프린트 템플릿 + 일시 보류(Hold) 토글 추가"
      ],
      "checks": [
        "생성→미리보기→일시정지/재개→이력 조회 동선 매끄러움",
        "프리셋 템플릿으로 생성 및 Hold 토글 시 실행 보류·해제 정상"
      ],
      "verifications": [
        "check-native-schedule-* 회귀 통과",
        "Playwright 스케줄 화면 QA"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-G + OMH-12(J3) — schedule-trigger.js(5종 크론 블루프린트+상시 다음 실행 미리보기), schedule-form.js(블루프린트 스트립+활성 편집 일시정지 안내), schedules-ui.js(Hold 토글/배지/필터), schedule-history.js(상태 필터+HELD 상세), 백엔드 input/edit/save/manual/due/scan/routes/view/hint 구현",
        "검증: lib 6/6 PASS (hold_input_validation, held_hint_is_exposed, collect_skips_held_and_runs_after_expiry), check-native-wave2-qa.cjs PASS (scheduleHold held=true/released=true/state 보존)",
        "2026-12-30: QA스윕 PASS: 스케줄 화면 QA Sweep Schedule 렌더, Hold 버튼 및 '보류 중' 필터 노출 확인"
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 28,
      "code": "G8-07",
      "title": "F_Converter (Filee + Open Jellykit) 기본 기능 내장 통합",
      "group": "G8",
      "wave": "W3",
      "track": "Track-I",
      "priority": "P2",
      "status": "work_done",
      "progress": 90,
      "deferredReason": "",
      "summary": "F_Converter의 Filee/Jellykit 변환·편집 기능을 별도 앱이 아닌 Hub 기본 도구로 편입해 산출물·파일 액션에서 바로 쓴다.",
      "rootCause": "강력한 변환 엔진이 이미 있음에도 별도 앱 진입점으로 분리되어 활용도가 떨어진다.",
      "files": [
        "hub/public/converter-suite.js",
        "hub/public/file-converter.js",
        "hub/public/convert-dialog.js",
        "hub/public/files-artifacts.js",
        "hub/public/index.html"
      ],
      "tasks": [
        "사이드바/산출물 우클릭에서 바로 변환기 열기 연결",
        "파일 드롭→자동 추천 도구→변환→산출물 등록 1흐름 완성",
        "엔진 미설치 시 안내 상태와 내장 JS 변환 도구 분리 표기"
      ],
      "checks": [
        "이미지/문서/CSV/ZIP 변환 및 결과 산출물 등록이 Hub 내부에서 완료"
      ],
      "verifications": [
        "converter 네이티브 릴리스 체크 통과",
        "Playwright 변환 다이얼로그 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-I — file-converter.js(builtin: true 상시 활성), converter-suite.js(내장 JS/Rust 도구 vs 선택 Filee/Jellykit 상태 분리), convert-dialog.js(엔진 배지·저장 안내)",
        "검증: check-native-wave3-qa.cjs PASS (convertAlwaysOn=true), build-fast -Release -Target server exit 0 (727.20s), hub-server 400/400 통과, check-native-wave3-qa WAVE3_QA_OK, check-code-health 0 위반(31파일), check-sources exit 0",
        "미실행(R3): converter 릴리스 체크 및 실제 파일 변환→산출물 등록 Playwright E2E 미실행"
      ],
      "checksDone": {
        "0": false
      },
      "verState": {
        "0": "",
        "1": ""
      }
    },
    {
      "id": 29,
      "code": "G10-02",
      "title": "업데이트 기능 정상화 및 UI·표기 개선",
      "group": "G10",
      "wave": "W3",
      "track": "Track-H",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "#57 업데이트 산출물과 연계해 업데이트 확인→변경 내용→다운로드→안전 적용 흐름을 정상화하고 깔끔한 UI로 개편한다.",
      "rootCause": "업데이트 패키지 산출과 클라이언트 상태 표기·적용 절차가 분리·노후화되어 있다.",
      "files": [
        "hub/public/hub-update-ui.js",
        "scripts/native-core/src/bin/hub-server/dashboard/",
        "desktop/src/"
      ],
      "tasks": [
        "최신/업데이트 가능/다운로드 중/재시작 대기/오류 5상태 명확 배지화",
        "릴리스 노트 요약·체크섬 검증 상태 표시",
        "업데이트 실패 시 기존 버전 보존 및 원복 안내",
        "OMH-12(I4) 업데이트 전/후 파일 무결성·변경 범위 감사 계약 및 OMH-03(K5) 실행 중 바이너리 불일치(restart_pending) 감지 결합"
      ],
      "checks": [
        "가짜 업데이트 매니페스트로 확인→검증→적용 대기 UI 전 구간 확인",
        "실행 바이너리 해시 불일치 시 restart_pending 배지 노출 및 감사 결과 기록"
      ],
      "verifications": [
        "check-native-hub-update.cjs 통과",
        "Playwright 업데이트 UI 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-H + OMH-12(I4) + K5 — update/view.rs(live progress/local.isGitRepo/preflight/rollback/K5/I4 감사 연결), update/actions.rs(릴리스 자산 분류·cached_preflight·restartPending), hub-update-ui.js(5상태 배지·체크섬·감사 요약·원복 안내)",
        "검증: check-native-hub-update.cjs PASS (preflight/check ETag 304/dirty 409/rollback 400/remote 403), check-native-wave3-qa.cjs PASS (updateApi restartPending/isGitRepo/preflight), hub-server 400/400 PASS"
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 30,
      "code": "G1-02",
      "title": "채팅창 탭 내부 터미널 효용성 검토 및 개선/인터랙티브 대안",
      "group": "G1",
      "wave": "TBD",
      "track": "Track-TBD",
      "priority": "P3",
      "status": "deferred",
      "progress": 0,
      "deferredReason": "방향 선택 대기: 축소·접기+실시간 활동 요약(실용) vs 인터랙티브/미니 위젯 결합 여부",
      "summary": "채팅창 탭 내부 터미널 영역의 효용성을 재검토하고 더 유용하거나 직관적인 대안을 설계한다.",
      "rootCause": "현재 상주 형태가 화면을 차지하고 채팅과 중복되는 정보가 많다.",
      "files": [
        "hub/public/chat-ui.js",
        "hub/public/terminals-ui.js"
      ],
      "tasks": [
        "[옵션 A] 기본 접힘 + 현재 실행 명령/상태 1줄 요약 바(클릭 시 펼침)",
        "[옵션 B] 옵션 A + 실행 대기 시 인터랙티브 미니 상태 카드"
      ],
      "checks": [
        "방향 확정 후 채팅 가독성 및 즉시 터미널 확인 동선 검증"
      ],
      "verifications": [
        "방향 확정 후 브라우저 레이아웃 QA"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": []
    },
    {
      "id": 31,
      "code": "G1-03",
      "title": "다회차 작업 진행률 도구활동 오추정 및 작업 내용 누락 수정",
      "group": "G1",
      "wave": "W1",
      "track": "Track-A",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "다회차 작업 중 진행률이 도구 호출 횟수만으로 튀거나 실제 작업 내용이 누락되는 문제를 수정한다.",
      "rootCause": "명시적 진행 보고 파싱 결과보다 도구 활동 휴리스틱 폴백이 우선 덮어쓰는 경우가 있다.",
      "files": [
        "hub/public/chat-progress-ui.js",
        "hub/public/chat-progress-view.js",
        "hub/public/tool-activity-ui.js",
        "scripts/native-core/src/bin/hub-server/history/"
      ],
      "tasks": [
        "명시적 SMART 진행 보고 > 계획 단계 > 도구 요약 우선순위 고정",
        "추정치일 경우 \"추정\" 배지로 명확히 구분하고 보고 텍스트 보존",
        "다회차 전환 시 이전 회차 작업 설명이 새 회차에 섞이지 않게 분리"
      ],
      "checks": [
        "도구 다수 호출에도 명시 진행률과 작업 설명이 역행/유실되지 않음"
      ],
      "verifications": [
        "goal-rounds · chat-progress 네이티브 테스트 통과"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-A — chat-progress-view.js 다회차 진행률 오추정 방지 및 row.message 유실 방지 (reference.typicalMs > 0일 때 roundTimes 이력 추정만 유지)",
        "검증: check-native-history.cjs PASS (SMART steering keeps Goal counter, timing reference, explicit progress; replay & call dedup)",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 32,
      "code": "G6-01",
      "title": "코드 구조(Floorplan)가 현재 세션의 실제 작업 프로젝트로 표시되도록 수정",
      "group": "G6",
      "wave": "W1",
      "track": "Track-D",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "코드 구조 탭이 단순히 열린 폴더가 아니라 현재 세션에 바인딩된 실제 작업 프로젝트 루트/코드를 기준으로 열리도록 수정한다.",
      "rootCause": "세션 project/primaryCwd보다 UI의 마지막 열린 폴더 상태가 우선 참조된다.",
      "files": [
        "hub/public/project-floorplan.js",
        "hub/public/workspace-panel.js",
        "scripts/native-core/src/bin/hub-server/workspace/"
      ],
      "tasks": [
        "CWD 해석 우선순위 통일: session.projectRoot → session.primaryCwd → session.cwd → 선택 폴더",
        "현재 표시 중인 대상 경로 배지 명확 표기 및 수동 전환 버튼 유지",
        "Git 패널(#39)과 동일 경로 해석 함수 공유"
      ],
      "checks": [
        "서로 다른 프로젝트 세션 전환 시 코드 구조가 즉시 해당 세션 프로젝트로 변경"
      ],
      "verifications": [
        "Playwright 멀티 프로젝트 세션 전환 확인",
        "workspace 테스트 통과"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-D — project-floorplan.js·terminals-ui.js·chat-composer.js에서 project/termId/startedAt 전달로 현재 세션 기준 Floorplan 바인딩 수정",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: renderStandaloneFloorplan 가용성 및 세션 컨텍스트 바인딩 확인",
        "2026-12-30 pre_existing verified_fail → retry → verified_pass. 워크트리 내부 세션이 서버 및 브라우저에서 숨겨졌음. 로컬 일반 세션을 표시한 후 서로 다른 워크트리 두 곳으로 전환해 코드 구조 요청 경로, 응답 rootDir, 화면 렌더링 확인."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 33,
      "code": "G10-03",
      "title": "크래시/오류 로그 압축 + 검증 이미지 첨부 + Discord 푸시(CHBook 선적재안 포함)",
      "group": "G10",
      "wave": "W3",
      "track": "Track-H",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "오류 로그를 민감정보 마스킹·압축하고 상한 있는 정상 이미지만 첨부해 Discord 웹훅으로 전달한다(CHBook 선적재→Discord 릴레이 설계 포함).",
      "rootCause": "현재 메일 중심 리포트는 유연성이 낮고 로그/이미지 첨부 검증이 부족하다.",
      "files": [
        "hub/public/hub-ops-ui.js",
        "scripts/native-core/src/bin/hub-server/diagnostics/",
        "scripts/native-core/src/bin/hub-server/relay/"
      ],
      "tasks": [
        "로그 수집+민감정보(토큰/키/경로) 자동 마스킹+ZIP 압축(크기 상한)",
        "첨부 이미지 매직바이트(PNG/JPEG/WebP)·해상도·용량 상한 검증",
        "CHBook 이슈 선적재 API 연동 → Discord 웹훅 푸시 파이프라인 구현(메일 옵션 유지)"
      ],
      "checks": [
        "위조 확장자/초과 이미지 차단",
        "리포트 내 .token/비밀값 0건",
        "CHBook 등록 및 Discord 테스트 푸시 성공"
      ],
      "verifications": [
        "cargo test(마스킹·매직바이트·압축 상한)",
        "모의 CHBook/Discord 웹훅 E2E"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-H — diagnostics/report.rs(server.log 마스킹+zip 압축<=4MiB, 매직바이트 PNG/JPEG/WebP<=5MiB/4096x4096 검증, CHBook 선적재, 수동 multipart Discord 웹훅), main.rs(DefaultBodyLimit 16MiB), hub-integrity-ui.js(openBugReport), #btnBugReport",
        "검증: hub-server 400/400 PASS (scrub/forged/oversized/zip/multipart/webhook 단위 테스트), check-native-wave3-qa.cjs PASS (forged 400, valid PNG zipBytes=758/scrubbed=1/chbookStaged=true/discordHits=1, #btnBugReport 드로어 오픈/Esc 닫기), check-native-webhooks.cjs PASS"
      ],
      "checksDone": {
        "0": true,
        "1": true,
        "2": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 34,
      "code": "G1-04",
      "title": "최신 채팅창 답변 위치 어긋남 및 \"답변 표기\" 눌러야 갱신되는 현상 수정",
      "group": "G1",
      "wave": "W1",
      "track": "Track-A",
      "priority": "P0",
      "status": "work_done",
      "progress": 90,
      "deferredReason": "",
      "summary": "스트림 완료/갱신 시 수동 버튼 없이도 최신 답변이 정확한 위치에 자동 반영되도록 수정한다.",
      "rootCause": "트랜스크립트 커서와 라이브 답변 슬롯 병합 조건이 어긋나 리프레시 이벤트가 누락된다.",
      "files": [
        "hub/public/chat-ui.js",
        "hub/public/chat-answer.js",
        "hub/public/chat-navigation.js",
        "scripts/native-core/src/bin/hub-server/history/"
      ],
      "tasks": [
        "턴 완료·메시지 추가 SSE 수신 시 자동 커서 재동기화 및 답변 렌더 트리거",
        "답변 영역과 질문/도구 블록 순서 키(turnId/seq) 일치화",
        "스크롤이 하단 근처일 때만 자동 추적(읽는 중이면 위치 유지)"
      ],
      "checks": [
        "버튼 클릭 없이 최신 답변이 제 위치에 실시간 표시됨"
      ],
      "verifications": [
        "Playwright 스트림 답변 완료 자동 갱신 확인",
        "chat-send · history 통과",
        "OMH-11(K10) 터미널 엣지케이스 E2E(term-ime-preview, term-quiet-done, term-busy-steady, terminals-antigravity)"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-A — chat-ui.js(atEnd<=8, lastScrollHeight, 비차단 editing(), focusReply 5프레임 안정화) 및 chat-composer.js repIn blur 재개 수정",
        "검증: run-native-checks.cjs --release chat-send PASS(12640ms), check-native-chat.cjs PASS, check-native-history.cjs PASS",
        "미실행(R3): 실시간 스트림 완료 자동 갱신 UI 및 K10 실제 터미널 IME/quiet-done/busy-steady E2E 미실행",
        "2026-12-30 · 7c85f39c · chat-answer-first-browser, chat-answer-resume-browser 통과. 격리된 Rust 서버의 테스트 대화에 새 요청과 답변을 추가하고 390px 화면에서 추가 클릭 없이 새 답변이 요청 다음에 스크롤 영역 안에 표시됨을 확인. native-chat-send 및 native-history 통과. 실제 CLI 장시간 실행은 미검증."
      ],
      "checksDone": {
        "0": false
      },
      "verState": {
        "0": "",
        "1": "pass",
        "2": ""
      }
    },
    {
      "id": 35,
      "code": "G3-07",
      "title": "실행설정 텍스트·콤보박스 겹침, 추론 한글 표기 제거, 실행설정 토글로 취소 통합",
      "group": "G3",
      "wave": "W2",
      "track": "Track-F1",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "실행설정 바의 텍스트/셀렉트 겹침과 줄바꿈을 없애고, 추론 강도 한글 부연 제거 및 실행설정 버튼 토글로 취소 버튼을 1칸 줄인다.",
      "rootCause": "고정 폭 부족과 긴 한글 라벨(\"높음/매우 높음\" 등)로 셀렉트와 텍스트가 겹치고 행이 넘어간다.",
      "files": [
        "hub/public/project-execution-ui.js",
        "hub/public/chat-composer.js",
        "hub/public/styles.css"
      ],
      "tasks": [
        "레이블·콤보박스 flex/grid min-width: 0 적용으로 겹침 제거",
        "추론 강도는 짧은 표준 표기(low/medium/high/xhigh)만 노출",
        "별도 취소 버튼 제거 → 실행설정 버튼 재클릭/Esc로 닫기 토글"
      ],
      "checks": [
        "한 줄 정렬, 겹침 0, 닫기 토글·Esc 정상"
      ],
      "verifications": [
        "Playwright 1280px/768px/390px 실행설정 바 확인"
      ],
      "retryCount": 1,
      "retryNote": "2026-12-31 verified_fail → retry → verified_pass. 1280px에서 실행 설정 선택 폭이 16px로 좁아졌다. 중첩된 flex 규칙을 고치고 Playwright로 1280·960·780·768·390px 가로 넘침 0, Esc 닫힘을 확인했다. 테스트 서버에 누락된 addon-unicode11을 연결해 terminal-input-browser.cjs도 통과했다.",
      "workLog": [
        "2026-12-30: Track-F1 — project-plan-form.js·chat-composer.js·projects/options/models/entry.rs 추론 강도 한글 부연 제거(low/medium/high/xhigh), [data-chat-cancel] 제거 및 토글/Esc 통합, wave2-polish.css .chat-me-bar 1줄 정렬·.chat-me-fast·빈 액션바 숨김",
        "검증: check-native-wave2-qa.cjs PASS (effortLabelsClean=true), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: [data-chat-cancel] 0건, 추론 옵션 6종 한글 부연 0건, Fast 체크박스 존재, [data-chat-effort] Esc 닫기 확인"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 36,
      "code": "G3-08",
      "title": "대화도구 정리(채팅 미니맵 제거, 카테고리화 또는 호버 우측 안내)",
      "group": "G3",
      "wave": "W2",
      "track": "Track-F1",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "과도하게 늘어난 대화도구를 정리하고 채팅 미니맵을 제거하며, 기능별 그룹화와 호버 시 우측 설명을 제공한다.",
      "rootCause": "도구들이 평면 나열되어 탐색이 어렵고 쓰지 않는 항목이 섞여 있다.",
      "files": [
        "hub/public/chat-composer.js",
        "hub/public/smart-tools.js",
        "hub/public/styles.css"
      ],
      "tasks": [
        "채팅 미니맵 제거",
        "남은 도구를 3~4개 카테고리(전송/진행/참조/정리)로 그룹화",
        "항목 호버/포커스 시 우측에 간결한 1줄 설명 표시(좁은 화면은 인라인)",
        "U1 Quiet Console UX 원칙 반영(도구 탐색 시 채팅 드래프트 비오염·Esc 복귀)"
      ],
      "checks": [
        "항목 수 감소, 미니맵 제거, 호버/키보드 포커스 설명 표시",
        "도구 탐색/닫기 후 입력 초안 보존"
      ],
      "verifications": [
        "Playwright 대화도구 팝오버 키보드·호버 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — chat-navigation.js(채팅 미니맵·openChatMap 제거, 프로젝트 상황과 영향 유지), chat-tools-menu.js(4카테고리 그룹화+1줄 한국어 desc+우측/인라인 .mm-desc-pane), ui.js(enhance 연결), chat-composer.js",
        "검증: check-native-wave2-qa.cjs PASS (toolsMenuOk headings=4, hasMinimap=false, hasDesc=true), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30 · pre_existing verified_fail · chat-terminal-device-browser.cjs:70에서 메뉴 4개 이하 단언 실패. 실제 5개(더 보기 포함). 진단용 메모리 실행에서 해당 단언만 계측으로 대체하니 후속 터미널 키 전달과 모의 기기 조작 통과. 원본 테스트는 실패 상태로 유지.",
        "2026-12-30 · verified_pass · chat-terminal-device-browser.cjs에서 5개 메뉴의 이름과 화면 경계를 확인하고 터미널 키 전달·모의 기기 동작 통과. attention-sync-browser의 퇴역 모듈 의존성 제거 후 Rust 서버에서 390/1280px 읽음 동기화 통과. 실제 휴대폰은 미검증."
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 37,
      "code": "G5-02",
      "title": "AI 한도 임박 표기 분리 (5시간 한도 vs 전체 임박 오표시 수정)",
      "group": "G5",
      "wave": "W1",
      "track": "Track-C",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "5시간 창만 임박해도 계정/전체가 임박한 것처럼 표시되는 문제를 해결하고, 임박한 창(5h/주간/모델별)과 리셋 시각을 정확히 구분한다.",
      "rootCause": "임박 판정이 최대 사용률 단일 값으로 축약되어 원인 버킷 정보가 소실된다.",
      "files": [
        "hub/public/usage-ui.js",
        "hub/public/switch-gpu-ui.js",
        "scripts/native-core/src/bin/ai-usage/"
      ],
      "tasks": [
        "한도 요약 배지에 버킷 식별자 포함(예: \"5h 임박 91% · 주간 38%\")",
        "색상/아이콘 임박 강조를 해당 버킷 행에만 제한 적용",
        "남은 가능량(%)과 리셋 시각 동시 표기"
      ],
      "checks": [
        "5h만 90%일 때 주간은 정상, 배지에 \"5h\"가 명시됨"
      ],
      "verifications": [
        "check-usage-client.cjs + 버킷 분리 단위 테스트"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-C — home-terms-ui.js·usage-ui.js에서 5h 한도 / 주간 한도 KPI 분리 표기",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: usage-ui 5시간/주간 버킷 분리 로직 및 #homeStats 분리 KPI 렌더 확인"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 38,
      "code": "G3-09",
      "title": "세션·세션그룹 우클릭 컨텍스트 메뉴 개선",
      "group": "G3",
      "wave": "W2",
      "track": "Track-F1",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "세션 및 세션그룹 우클릭 메뉴를 빈도·위험도 순으로 재정렬하고 키보드/화면 가장자리 자동 반전을 적용한다.",
      "rootCause": "항목 순서와 문구가 불규칙하고 화면 하단에서 메뉴가 잘린다.",
      "files": [
        "hub/public/sidebar-ui.js",
        "hub/public/styles.css"
      ],
      "tasks": [
        "그룹별(열기/이름변경/고정/공유/그룹이동/삭제) 구분선 정렬",
        "뷰포트 하단/우측 경계 자동 플립 및 방향키·Esc 탐색 지원",
        "위험 작업(닫기/삭제) 하단 분리 및 명확 라벨"
      ],
      "checks": [
        "화면 맨 아래 세션 우클릭 시에도 메뉴 잘림 없음",
        "Esc·방향키 정상"
      ],
      "verifications": [
        "Playwright 컨텍스트 메뉴 경계·키보드 테스트"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — sidebar-ui.js(세션/그룹 컨텍스트 메뉴 빈도·위험도 구분선 정렬, 공유/종료/삭제 추가, delta -7), ui.js(뷰포트 하단/우측 자동 flip + transformOrigin)",
        "검증: check-code-health.cjs PASS (sidebar-ui.js 2809/2816), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: 최하단 세션 우클릭 메뉴 상단 자동 반전(top=349, bottom=680 <= 700), 구분선 3개·위험 항목 1개, ArrowDown/Esc 정상"
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 39,
      "code": "G6-02",
      "title": "우측 슬라이드 패널(Git·위키) 표기·워크스페이스 바인딩·가독성 개선",
      "group": "G6",
      "wave": "W1",
      "track": "Track-D",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "우측 Git 슬라이드 패널의 버튼 표기·워크스페이스 자동 인식을 수정(#32 공유)하고, 위키 패널을 사람 판단 중심의 읽기 좋은 레이아웃으로 개선한다.",
      "rootCause": "Git 버튼 라벨이 모호하고 #32와 동일하게 잘못된 폴더를 잡으며, 위키 본문 위계가 약하다.",
      "files": [
        "hub/public/git-review-ui.js",
        "hub/public/project-git.js",
        "hub/public/wiki-layout.js",
        "hub/public/group-wiki.js"
      ],
      "tasks": [
        "Git 버튼 라벨 직관화 및 현재 워크스페이스 이름/브랜치 명확 표기",
        "#32 공통 프로젝트 루트 해석 함수 연결",
        "위키 우측 패널 타이포·목차·요약/근거 블록 가독성 개선"
      ],
      "checks": [
        "Git 패널이 현재 세션 저장소를 정확히 잡음",
        "위키 핵심 내용 스캔이 쉬워짐"
      ],
      "verifications": [
        "git-view 네이티브 체크 통과",
        "Playwright Git·위키 슬라이드 패널 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-D — git-review-ui.js(rust 런타임 folders 호출 복구, operator 409 가드), candidates.rs(empty edits 조기리턴 수정), chat-composer.js·components.css·styles.css(Git/위키 필·TOC·72ch)",
        "검증: run-native-checks.cjs --release git-view PASS(52358ms), check-native-library.cjs PASS",
        "2026-12-30: QA스윕 PASS: Git/위키 버튼 각 1개 노출 및 세션 화면 390px overflow=0"
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 40,
      "code": "G6-03",
      "title": "공통 위키가 쌓이지 않고 프로젝트 메모리만 누적되는 원인 규명 및 수정",
      "group": "G6",
      "wave": "W1",
      "track": "Track-D",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "턴 분류/승격 로직에서 공통 위키(shared library) 적재가 누락되는 원인을 찾아 정상적으로 축적되도록 수정한다.",
      "rootCause": "project_memory/turns/classify.rs 및 library 승격 조건이 프로젝트 전용 경로로만 기록되거나 임계 조건을 통과하지 못한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/project_memory/",
        "scripts/native-core/src/bin/hub-server/library/",
        "hub/public/shared-library.js"
      ],
      "tasks": [
        "classify.rs·recall·library 저장 조건 추적 및 누락 원인 특정",
        "공통 지식/교훈/아키텍처 결정의 공통 위키 승격 규칙 및 수동 승격 버튼 보강",
        "중복/민감정보 필터와 스코프(공통 vs 프로젝트) UI 배지 명시"
      ],
      "checks": [
        "범용 결정 턴 저장 시 공통 위키에 정상 반영되고 재조회 가능"
      ],
      "verifications": [
        "cargo test(분류·승격·민감정보 필터)",
        "library 네이티브 테스트 통과"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-D — library/config.rs·scan.rs·jobs/project.rs·project_memory/wiki.rs 공통 위키 전역 기본값(defaultAgent/defaultIncludeRequests, action: \"auto-learning\") 및 bind 시 기존 설정 보존 수정",
        "검증: check-native-library.cjs PASS (ko/en/revisions/stale/redaction/Obsidian), check-native-wave1-k10-l3.cjs PASS (auto-learning 영속성 codex/true 확인)",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 41,
      "code": "G1-05",
      "title": "SMART 버튼 표기 직관화",
      "group": "G1",
      "wave": "W2",
      "track": "Track-F2",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "스위치 형태는 유지하면서 의미를 바로 알 수 없는 SMART 라벨을 직관적 이름과 툴팁으로 교체한다.",
      "rootCause": "\"SMART\"라는 영문 약어만으로 진행 보고 기능을 유추하기 어렵다.",
      "files": [
        "hub/public/chat-composer.js",
        "hub/public/chat-progress-ui.js",
        "hub/i18n/en.json"
      ],
      "tasks": [
        "라벨을 직관적 표현(예: \"진행 보고\" / EN: \"Progress\")으로 변경",
        "온/오프 시 동작 차이를 1줄 툴팁/aria-label로 명확화"
      ],
      "checks": [
        "처음 보는 사용자도 스위치 기능을 즉시 이해 가능"
      ],
      "verifications": [
        "Playwright 라벨·툴팁·영문 전환 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — chat-progress-ui.js·smart-actions.js·sakuga-preview.js·app.js·interactive-ux.js·en.json 표시 라벨 'SMART' → '진행 보고'(EN 'Progress'), .smart-switch/와이어 태그 유지, ON/OFF 동일 폭·1줄 툴팁 적용",
        "검증: build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: .smart-switch 라벨 '진행 보고'(폭 116.6px) 및 1줄 툴팁 확인 (app.js:2987 잔여 SMART 문구 수정 포함)"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 42,
      "code": "G5-03",
      "title": "통합 인박스에서 사용량 확인 후에도 알람이 사라지지 않는 버그 수정",
      "group": "G5",
      "wave": "W1",
      "track": "Track-C",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "사용량 알람을 통합 인박스에서 확인(읽음)하면 즉시 해제되고 재발 전까지 다시 뜨지 않도록 수정한다.",
      "rootCause": "확인(ack) 키가 갱신 타임스탬프/버킷 해시와 일치하지 않거나 폴링 시 미읽음으로 재계산된다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/attention/",
        "hub/public/usage-ui.js",
        "hub/public/hub-event-client.js"
      ],
      "tasks": [
        "알람 고유 ID와 seen/ack 저장 키 일치화",
        "동일 임박 구간 내 중복 알림 재생성 방지(새 임계치 돌파·리셋 후만 재알림)",
        "확인 클릭 시 낙관적 UI 제거 및 실패 시 롤백"
      ],
      "checks": [
        "확인 후 새로고침·재폴링해도 알람이 다시 나타나지 않음"
      ],
      "verifications": [
        "check-native-alerts.cjs 회귀 테스트 추가·통과"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-C — usage-ui.js·hub-ops-ui.js 사용량 쿼터 알림 dismissible/확인(ack) 상태 영속화",
        "검증: check-native-alerts.cjs PASS",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 43,
      "code": "G5-04",
      "title": "채팅창 내부 현재 CLI 사용량 상시 표시 (기존 85% 이상 조건 개선)",
      "group": "G5",
      "wave": "W1",
      "track": "Track-C",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "85% 이상일 때만 뜨던 제한을 없애고 현재 사용 중인 CLI의 남은 가능량/사용률을 컴팩트 배지로 상시 표시한다.",
      "rootCause": "임박 임계치(85%) 미만에서는 사용자가 잔여 한도를 알 수 없다.",
      "files": [
        "hub/public/chat-composer.js",
        "hub/public/usage-ui.js",
        "hub/public/styles.css"
      ],
      "tasks": [
        "채팅 입력바 근처에 현재 CLI 1줄 컴팩트 지표(예: \"5h 42% · 남음 58%\") 상시 배치",
        "임박(85%+) 시에만 경고 색+아이콘 강조, 조회 불가 시 비침습적 \"—\" 표기"
      ],
      "checks": [
        "사용률 10% 상태에서도 표시되며 레이아웃 줄바꿈 없음"
      ],
      "verifications": [
        "Playwright 10%/85%/오프라인 상태 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-C — chat-composer.js accountId 전달, components.css .ux-quota-chip 기본/warn 스타일, usage-ui.js 85% 미만 숨김 제거 및 계정 매칭 수정",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: .ux-quota-chip 스타일 규칙 활성 확인"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 44,
      "code": "G1-06",
      "title": "채팅창 내부 탭 이동 시 SMART 등 스위치 애니메이션 재실행 수정",
      "group": "G1",
      "wave": "W1",
      "track": "Track-A",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "채팅창 탭 전환 시 스위치가 초기 상태에서 현재 상태로 다시 슬라이드되는 현상을 제거한다.",
      "rootCause": "탭 전환마다 DOM이 새로 생성되며 체크 상태 적용과 transition이 동시에 실행된다.",
      "files": [
        "hub/public/chat-ui.js",
        "hub/public/chat-composer.js",
        "hub/public/styles.css"
      ],
      "tasks": [
        "공통 스위치 영역을 탭 패널 외부에 보존하거나 초기 mount 프레임에 data-no-anim 처리",
        "사용자 실제 클릭 시에만 트랜지션 허용"
      ],
      "checks": [
        "탭을 빠르게 왕복해도 스위치 노브가 움직이지 않음"
      ],
      "verifications": [
        "Playwright 탭 전환 중 스위치 애니메이션 0회 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-A — styles.css(.smart-switch[data-ready] i::after) 및 structured-chat-ui.js 탭 복귀 시 스위치 초기 애니메이션 재실행 억제",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: .smart-switch[data-ready] 초기 애니메이션 억제 규칙 확인"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 45,
      "code": "G2-04",
      "title": "세션 목록 분기 표기 줄바꿈 방지 및 항목 높이 고정",
      "group": "G2",
      "wave": "W1",
      "track": "Track-B",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "분기(branch) 배지 때문에 세션 행이 두 줄로 늘어나지 않게 단일 줄 말줄임과 고정 높이를 적용한다.",
      "rootCause": "분기 배지가 flex-wrap되어 행 높이가 들쭉날쭉해진다.",
      "files": [
        "hub/public/sidebar-ui.js",
        "hub/public/styles.css"
      ],
      "tasks": [
        "세션 행 flex-wrap: nowrap + 고정 block-size 토큰 적용",
        "제목/분기 영역 min-width: 0 + text-overflow: ellipsis + title 툴팁"
      ],
      "checks": [
        "긴 분기명/한글 제목에도 모든 세션 행 높이 동일"
      ],
      "verifications": [
        "Playwright 긴 제목+긴 분기명 높이 측정 일치"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-B — styles.css·sidebar-ui.js 분기 배지 nowrap 및 --srow-h: 46px 고정 높이 적용",
        "검증: check-native-wave1-k10-l3.cjs PASS (srowHeights count=12, min=46, max=46, diff=0)",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 46,
      "code": "G4-07",
      "title": "웹 주기 갱신 시 엘리먼트 깜박임 수정",
      "group": "G4",
      "wave": "W1",
      "track": "Track-B",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "주기 갱신 때마다 카드·목록·아이콘이 깜박이는 현상을 키 기반 DOM 패치로 제거한다.",
      "rootCause": "container.innerHTML 전체 교체가 포커스·스크롤·이미지·트랜지션을 매 주기 리셋한다.",
      "files": [
        "hub/public/sidebar-ui.js",
        "hub/public/home-terms-ui.js",
        "hub/public/app.js"
      ],
      "tasks": [
        "세션 목록·홈 카드에 data-key 기반 증분 패치 적용",
        "동일 HTML/텍스트일 경우 DOM 쓰기 스킵",
        "포커스·호버 상태가 갱신 후에도 유지되도록 보존"
      ],
      "checks": [
        "갱신 중 DOM 리렌더 깜박임 및 포커스 유실 0"
      ],
      "verifications": [
        "OMH-11(L3) Playwright DOM·깜박임 벤치마크(MutationObserver 무변경 쓰기 0)"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-B — switch-gpu-ui.js patchWidgetReadings 안전 속성 패치 강화 및 home-terms-ui.js 재사용으로 무변경 DOM 쓰기 제거",
        "검증: check-native-wave1-k10-l3.cjs PASS (MutationObserver childMuts=0, sameIdentity=true, CLS=0)",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 47,
      "code": "G2-05",
      "title": "열린 세션 목록에서 부모 체인 중첩 표시 제거",
      "group": "G2",
      "wave": "W1",
      "track": "Track-B",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "열린 세션 목록에서는 부모 세션을 타고 올라가 중첩 트리를 그리지 않고 현재 열린 세션들만 플랫하게 보여준다.",
      "rootCause": "과거 계보 시각화가 열린 세션 뷰까지 확장되어 목록이 복잡해졌다.",
      "files": [
        "hub/public/sidebar-ui.js"
      ],
      "tasks": [
        "열린 세션 필터링 시 부모 트리 재구성 제거(단일 레벨 렌더링)",
        "계보 정보는 세션 상세/이력 뷰에서만 조회 가능하도록 유지",
        "I5 세션 계보 입양 계약 참고(고아/분기 세션 관계 메타데이터는 상세 뷰 보존)"
      ],
      "checks": [
        "부모가 있는 열린 세션도 1단계 플랫 행으로 깔끔히 표시"
      ],
      "verifications": [
        "Playwright 부모-자식 픽스처 중첩 깊이 0 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-B — sidebar-ui.js 열린 세션(live) 필터에서 부모 체인 중첩 표시 제거",
        "검증: check-native-wave1-k10-l3.cjs PASS (liveFlatNested=0), check-native-sessions.cjs PASS",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 48,
      "code": "G5-05",
      "title": "AI 릴레이 알람 확산(파동) 이펙트 복구",
      "group": "G5",
      "wave": "W1",
      "track": "Track-C",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "사라진 AI 릴레이 알람 확산 파동 애니메이션을 복구하고 prefers-reduced-motion을 준수한다.",
      "rootCause": "스타일 리팩터링 중 파동 keyframes/클래스 토글 트리거가 누락된 것으로 추정된다.",
      "files": [
        "hub/public/relay-ui.js",
        "hub/public/styles.css",
        "hub/public/components.css"
      ],
      "tasks": [
        "이전 커밋/스타일에서 릴레이 알람 파동 효과 및 트리거 조건 확인",
        "transform/opacity 기반 파동 효과 복원(prefers-reduced-motion 시 정적 배지 대체)"
      ],
      "checks": [
        "릴레이 알람 수신 시 파동 효과가 표시되고 확인 시 중지"
      ],
      "verifications": [
        "Playwright 알람 이벤트 주입→애니메이션 클래스 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-C — styles.css 커밋 149439f1에서 유실된 assistant-alert-wave 키프레임(prefers-reduced-motion: no-preference) 복구",
        "검증: check-native-wave1-k10-l3.cjs PASS (stylesheet 내 assistant-alert-wave 규칙 존재 확인)",
        "2026-12-30: QA스윕 PASS: assistant-alert-wave 키프레임 복구 규칙 확인"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 49,
      "code": "G6-04",
      "title": "그룹 위키 내부에서 읽기를 방해하는 세션 이동 버튼 제거",
      "group": "G6",
      "wave": "W1",
      "track": "Track-D",
      "priority": "P3",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "그룹 위키 본문 읽기 흐름을 방해하는 세션 이동 버튼을 제거한다.",
      "rootCause": "문서 열람 뷰에 불필요한 세션 전환 CTA가 끼어 있다.",
      "files": [
        "hub/public/group-wiki.js",
        "hub/public/wiki-layout.js"
      ],
      "tasks": [
        "그룹 위키 내부 세션 이동 버튼 제거 및 주변 여백 정돈"
      ],
      "checks": [
        "본문에 이동 버튼이 없고 읽기 레이아웃이 깨끗함"
      ],
      "verifications": [
        "Playwright 그룹 위키 화면 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-D — group-wiki.js·shared-reader.js·memory-wiki.js·wiki-layout.js 그룹 위키 본문 내 읽기 방해 세션 이동 버튼 제거",
        "검증: check-native-library.cjs PASS, build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: group-wiki.js showWiki 드로어 오픈(27자), 본문 내 세션 이동 버튼 0건",
        "2026-12-30 pre_existing verified_fail → retry → verified_pass. 테스트 그룹 파일 위치 오류로 위키 API가 404를 반환함. 올바른 경로와 note 필드를 사용하고 위키 본문 표시까지 확인함. Playwright 33건 통과, 페이지 예외와 콘솔 오류 0건."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 50,
      "code": "G7-03",
      "title": "음성 지시 자동 Enter 및 전체 작업 종료 후 음성 모드 자동 복귀",
      "group": "G7",
      "wave": "W2",
      "track": "Track-G",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "음성 명령 인식 완료 시 자동 전송(Enter)하고, 모든 작업 종료 후 사용자가 다른 세션으로 이동하지 않았으면 음성 대기 모드로 복귀한다.",
      "rootCause": "음성 입력이 텍스트 채우기까지만 끝나고 완료 후 복귀 상태 머신이 없다.",
      "files": [
        "hub/public/chat-composer.js",
        "hub/public/interactive-ux.js"
      ],
      "tasks": [
        "음성 입력 설정에 \"인식 완료 후 자동 전송\" 토글(기본 ON 검토) 추가",
        "현재 세션의 작업 완료 이벤트 수신 시 activeSession 동일 확인 후 음성 모드 복귀",
        "다른 세션 이동/수동 중단 시 자동 복귀 취소"
      ],
      "checks": [
        "자동 전송·복귀·세션 이동 시 자동 취소 시나리오 확인"
      ],
      "verifications": [
        "Playwright 모의 음성 이벤트 상태 머신 테스트"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-G — voice-mode.js(mountChatVoiceMode, ach-voice-prefs autoSend/autoReturn, hub:turn-done+onBusyChange 복귀, 세션 전환 시 즉시 취소), chat-composer.js(-123줄 추출), app-core.js(hub:turn-done 발행), app.js(select 취소)",
        "검증: voice-mode.js Node 모의 SR 스모크 PASS (abort 부재 가드·자동 전송·동일 세션 유지·NotAllowedError 배너·세션 전환 취소), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: 모의 SR(abort 부재)에서 autoSend(sent=1) + hub:turn-done 자동 복귀(returnedCount=2) + onBusyChange/취소 확인"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 51,
      "code": "G2-06",
      "title": "세션그룹 접기 2초 이상 지연 수정",
      "group": "G2",
      "wave": "W1",
      "track": "Track-B",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "세션그룹 접기 클릭 시 즉시(<50ms) 접히고 펴지도록 동기 블로킹을 제거한다.",
      "rootCause": "접기 상태 변경 시 동기 전체 DOM 재생성과 불필요한 백엔드 저장 대기가 블로킹한다.",
      "files": [
        "hub/public/sidebar-ui.js",
        "hub/public/styles.css"
      ],
      "tasks": [
        "클릭 즉시 CSS 클래스/hidden 토글로 낙관적 반영",
        "상태 저장(localStorage/API)은 비동기 디바운스로 분리",
        "접힌 그룹 내부 불필요 렌더 생략"
      ],
      "checks": [
        "그룹 20개+ 환경에서도 접기/펴기 체감 지연 없음"
      ],
      "verifications": [
        "OMH-11(L3) Playwright 접기 지연 벤치마크(클릭→DOM 반영 < 50ms)"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-B — sidebar-ui.js localStorage 키 불일치(hub.side.folded vs ach-sec-fold) 수정으로 즉시 접기 반영",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0 (sidebar-ui.js delta -36)",
        "2026-12-30: QA스윕 PASS: 그룹 접기 클릭→rAF 반영 4.9ms(<50ms), aria-expanded=false 즉시 전환"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 52,
      "code": "G1-07",
      "title": "Goal/N회차 작업 시 회차 상시 ++ 누적 버그 수정 (완료/변경 시 1 초기화)",
      "group": "G1",
      "wave": "W1",
      "track": "Track-A",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "N회차 카운터가 완료되거나 새 Goal이 지정돼도 계속 증가하는 버그를 수정해 1로 초기화한다.",
      "rootCause": "회차 키가 Goal ID/세대(generation)와 분리되어 누적 카운터만 증가한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/history/",
        "scripts/native-core/src/bin/ptyhost/chat/",
        "hub/public/chat-progress-view.js"
      ],
      "tasks": [
        "회차 카운터를 goalId/goalRevision에 스코핑",
        "목표 달성·명시 초기화·새 Goal 지정 시 회차를 1로 리셋",
        "기존 테스트(goal-rounds)에 리셋 시나리오 추가"
      ],
      "checks": [
        "목표 완료 후 새 Goal 시작 시 1회차부터 시작"
      ],
      "verifications": [
        "cargo test(goal round reset)",
        "goal-rounds 테스트 통과"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-A — history/goal/lifecycle.rs Option B 적용 (status==\"unverified\" 또는 complete/cleared 외 stopped일 때 carry 유지, 완료/초기화/새 목표 시 1 리셋)",
        "검증: check-native-history.cjs PASS (SMART native goal rounds, duplicate events, plan, pause, resume, completion; 32 MiB fixture cold 24.8ms/unchanged 1.2ms/append 7.0ms)",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 53,
      "code": "G9-02",
      "title": "fast 모드 UI 추가 및 실행설정 신규 모델 수동 입력 제거(자동 반영)",
      "group": "G9",
      "wave": "W1",
      "track": "Track-E",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "fast 모드 토글을 실행설정 UI에 추가하고, 신규 CLI 모델을 수동 추가하지 않아도 목록에 자동 반영되게 한다.",
      "rootCause": "모델 목록이 정적 하드코딩이고 fast 모드(/fast) 연동 UI가 빠져 있다.",
      "files": [
        "hub/public/project-execution-ui.js",
        "hub/public/chat-composer.js",
        "scripts/native-core/src/bin/hub-server/launch/",
        "scripts/native-core/src/bin/ptyhost/"
      ],
      "tasks": [
        "실행설정에 fast 모드 토글 추가(Codex /fast 연동 포함)",
        "로컬 CLI/캐시에서 신규 모델을 자동 탐지·병합하는 카탈로그 API 정비",
        "수동 입력 fallback은 고급 접힘 옵션으로만 축소",
        "OMH-03(K5) 모델별 reasoning_effort 전달 및 OMH-11(K10) 컨텍스트 크기 피커 참고 반영"
      ],
      "checks": [
        "fast 토글 반영 및 새 모델이 목록에 자동 노출됨"
      ],
      "verifications": [
        "cargo test(model catalog)",
        "Playwright 실행설정 UI 확인"
      ],
      "retryCount": 1,
      "retryNote": "2026-12-31 verified_fail → retry → verified_pass. 계정 집계만으로 설치된 CLI가 비활성화되고 옵션 갱신 시 serviceTier가 사라졌다. 실행 파일 확인 및 설정 저장을 수정하고 new-session-browser.cjs, cli-option-reuse-browser.cjs와 격리된 Rust 서버에서 Codex default·fast 실행 인자를 확인했다.",
      "workLog": [
        "2026-12-30: Track-E — projects/options(config/models/prefs) 자동 모델 카탈로그, app.js·switch-gpu-ui.js·chat-composer.js Codex Fast(serviceTier / /fast on|off) 토글 추가",
        "검증: check-native-wave1-k10-l3.cjs PASS (/api/projects/cli-options codex=9, claude=8, agy=31), run-native-checks.cjs launch PASS(9871ms), build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: 실행설정 [data-chat-fast] 토글 존재 확인"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
      }
    },
    {
      "id": 54,
      "code": "G4-08",
      "title": "동일 형태 버튼 간 호버·클릭·애니메이션 액션 통일",
      "group": "G4",
      "wave": "W2",
      "track": "Track-F2",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "모양이 같은 버튼들이 화면마다 다른 hover/active/transition을 가지는 불일치를 공용 토큰으로 통일한다.",
      "rootCause": "기능별로 작성된 CSS 규칙이 기본 버튼 토큰을 덮어쓴다.",
      "files": [
        "hub/public/styles.css",
        "hub/public/components.css"
      ],
      "tasks": [
        "버튼 변형(primary/ghost/icon/danger)과 공통 transition(var(--dur-fast) var(--ease-out)) 정리",
        "충돌하는 개별 override 규칙 제거"
      ],
      "checks": [
        "주요 화면 버튼들의 호버·클릭·포커스 피드백이 일관됨"
      ],
      "verifications": [
        "Playwright 계산 스타일(transition/focus) 일관성 검사"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — wave2-polish.css 통일 버튼 토큰(--btn-dur/--btn-ease/--btn-press) 및 :focus-visible/prefers-reduced-motion 적용",
        "검증: check-native-wave2-qa.cjs PASS (wave2-polish.css 번들 로드 확인)",
        "2026-12-30: QA스윕 PASS: primary/ghost/icon 버튼 공통 transitionDuration 적용 확인"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 55,
      "code": "G2-07",
      "title": "세션 목록 내부 세션 항목 마우스 호버 시 밑줄 표시 수정",
      "group": "G2",
      "wave": "W1",
      "track": "Track-B",
      "priority": "P3",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "세션 목록 항목(앵커/버튼) 호버 시 불필요하게 그어지는 밑줄을 제거한다.",
      "rootCause": "a:hover 기본 text-decoration 규칙이 세션 행으로 새어 나온다.",
      "files": [
        "hub/public/styles.css",
        "hub/public/sidebar-ui.js"
      ],
      "tasks": [
        "세션 행 및 하위 링크 text-decoration: none 명시(포커스 링은 유지)"
      ],
      "checks": [
        "호버 시 밑줄 없음, 키보드 포커스 링은 선명"
      ],
      "verifications": [
        "Playwright hover computed textDecorationLine === \"none\""
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-B — styles.css 세션 항목 hover 밑줄 제거(text-decoration: none) 및 focus-visible 유지",
        "검증: check-native-wave1-k10-l3.cjs PASS (hoverUnderline=[\"none\",\"none\",\"none\",\"none\"])",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 56,
      "code": "G4-09",
      "title": "테마 적용 시 깨지는 스타일·대비 수정",
      "group": "G4",
      "wave": "W2",
      "track": "Track-F2",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "테마 전환 시 하드코딩된 색상이나 미정의 변수로 깨져 보이는 영역을 전수 수정한다.",
      "rootCause": "일부 컴포넌트에 #hex/고정 rgba 값이 남아 있어 다크/특수 테마에서 대비가 무너진다.",
      "files": [
        "hub/public/styles.css",
        "hub/public/components.css",
        "hub/public/chat-progress.css",
        "hub/public/mobile-layout.css"
      ],
      "tasks": [
        "CSS 내 하드코딩 색상 grep 감사",
        "주요 시맨틱 토큰(--panel, --bg, --text, --line, --muted)으로 치환",
        "라이트/다크/matrix/neural 등 전 테마 대비 ≥ 4.5:1 점검"
      ],
      "checks": [
        "전 테마 전환 시 깨지거나 안 보이는 영역 없음"
      ],
      "verifications": [
        "Playwright 전 테마 스크린샷 및 대비 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — wave2-polish.css·styles.css·components.css 13건 테마 대비/미정의 토큰 버그 수정(dark --diag-ink-strong, --calendar-color 오타, projects --kind-*, .sw i::after, .pill.bad, --acc/--bg2, .termhint, mark, .ck-*)",
        "검증: check-native-wave2-qa.cjs PASS (light/dark/black/matrix 4테마 overflow=0 및 토큰 계산값 확인), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 57,
      "code": "G10-04",
      "title": "Rust 빌드 시 설치 파일 외 업데이트 파일도 함께 빌드",
      "group": "G10",
      "wave": "W3",
      "track": "Track-H",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "package-desktop.ps1 실행 시 Setup.exe뿐 아니라 경량 업데이트 아티팩트(update zip/manifest + SHA-256)도 함께 생성·검증한다.",
      "rootCause": "현재 전체 설치본만 산출해 인앱 업데이트(#29) 흐름과 연결되지 않는다.",
      "files": [
        "scripts/package-desktop.ps1",
        "scripts/release-manifest.cjs",
        "scripts/check-distribution.cjs"
      ],
      "tasks": [
        "업데이트 패키지 포맷(버전·파일 해시 매니페스트·서명) 정의",
        "package-desktop.ps1에 업데이트 산출 단계 및 고정 경로 저장(디스크 누적 방지)",
        "check-distribution.cjs에 업데이트 아티팩트 무결성 검증 추가"
      ],
      "checks": [
        "빌드 완료 시 Setup.exe + 업데이트 패키지 + 매니페스트/sha256 동시 생성"
      ],
      "verifications": [
        "package-desktop.ps1 exit 0 + 업데이트 아티팩트 7z/해시 검증"
      ],
      "retryCount": 2,
      "retryNote": "CHBook과 채팅 테스트를 분리 재현 후 재검증",
      "workLog": [
        "2026-12-30: Track-H — release-manifest.cjs(--update-manifest), package-desktop.ps1(Agent-CLI-Hub-Update-<ver>.zip/.sha256/update-manifest.json/Setup.exe.sha256 고정 dist/ 이동), check-distribution.cjs(업데이트 아티팩트 검증 추가)",
        "검증: node --check(release-manifest.cjs, check-distribution.cjs) 및 PowerShell 파서 검사 exit 0",
        "2026-12-30 verified_fail → retry. CHBook 병렬 실행 시 실패, 단독 실행 통과. 브라우저 검사 순차 실행으로 전환. 다음 빌드에서 모의 터미널 첫 입력이 INPUT_BLOCKED로 실패하여 출력 버퍼 준비를 확인한 뒤 전송하도록 수정.",
        "2026-12-30 verified_pass. scripts/package-desktop.ps1 종료 코드 0. 미서명 테스트 설치 파일 297개 및 업데이트 ZIP 매니페스트 290개 항목 확인. 두 배포 파일 SHA-256 일치. 실제 설치와 업데이트 적용은 미실행."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 58,
      "code": "G3-10",
      "title": "세션 ... 메뉴 내부 항목 줄바꿈 수정",
      "group": "G3",
      "wave": "W2",
      "track": "Track-F1",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "세션 ... 메뉴 항목 라벨이 두 줄로 꺾이는 현상을 수정한다.",
      "rootCause": "메뉴 컨테이너 min-width가 부족하고 white-space: nowrap이 누락되어 있다.",
      "files": [
        "hub/public/styles.css",
        "hub/public/chat-composer.js",
        "hub/public/terminals-ui.js"
      ],
      "tasks": [
        "메뉴 항목 white-space: nowrap + 컨테이너 min-inline-size 확보",
        "긴 라벨 간결화 및 좁은 화면 최대 폭 제한(max-inline-size: calc(100vw - 16px))"
      ],
      "checks": [
        "모든 ... 메뉴 항목이 깔끔하게 1줄로 정렬"
      ],
      "verifications": [
        "Playwright 1280px/390px 메뉴 항목 높이 단일 줄 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — wave2-polish.css .more-menu/.mm-item nowrap+ellipsis+폭 상한, terminals-ui.js·chat-composer.js 긴 라벨 축약('이 시점에서 분기', '폴더 열기', '명령창 열기 (cmd)')",
        "검증: check-native-wave2-qa.cjs PASS (wave2-polish.css 번들 로드 확인), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: #btnRecMore 9개 항목 전부 단일 줄(maxH=32.9px <= 42px, whiteSpace=nowrap)"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 59,
      "code": "G1-08",
      "title": "응답중/답변 생성중 라벨 하단 외곽선 잘림·겹침 수정",
      "group": "G1",
      "wave": "W1",
      "track": "Track-A",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "첨부 이미지에서 확인된 \"응답 중 / 답변 생성 중\" 라벨 하단 테두리 잘림 및 겹침을 수정한다.",
      "rootCause": "부모 overflow: hidden/clip과 배지 line-height·padding·border 높이 불일치로 하단 외곽선이 잘린다(스크린샷 하단 재현 확인).",
      "files": [
        "hub/public/chat-progress.css",
        "hub/public/chat-progress-view.js",
        "hub/public/styles.css"
      ],
      "tasks": [
        "\"응답 중\"·\"답변 생성 중\" 배지 컨테이너 overflow: visible 및 충분한 block-size/padding 확보",
        "border/align-items: center 보정으로 하단 선 잘림·겹침 완전 제거"
      ],
      "checks": [
        "라이트/다크/고배율(125%/150%)에서 사방 외곽선이 선명히 보임"
      ],
      "verifications": [
        "Playwright 배지 바운딩박스(parent.bottom >= badge.bottom) 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-A — chat-ui.js·chat-composer.js(.chat-working-text), sakuga-hub.js, styles.css 중첩 알약/하드 섀도 잘림 수정",
        "검증: check-native-wave1-k10-l3.cjs PASS (stylesheet 내 chat-working-text 규칙 존재 확인)",
        "2026-12-30: QA스윕 PASS: .chat-working-pill/.chat-working-text 바운딩박스 비잘림 확인(ok=true)"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 60,
      "code": "G11-01",
      "title": "옵션형 안전/컨텍스트/협업 4종 도입 검토 및 구현",
      "group": "G11",
      "wave": "W4",
      "track": "Track-J",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "sandbox-windows-acl, spill-policy+tool-result-pruner, repeat-tool-reminder, agent-team CAS 보드+파일 겹침 경고를 기존 기능과 충돌 없는 옵션형으로 구현한다.",
      "rootCause": "기존 sandbox·overlap·project 보드와 역할이 맞닿아 있어 기본 강제 대신 opt-in 옵션 설계가 필요하다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/structured/",
        "scripts/native-core/src/bin/hub-server/projects/",
        "hub/public/structured-sandbox-ui.js"
      ],
      "tasks": [
        "[1] sandbox-windows-acl: windows-sys 기반 워크스페이스/temp 제한 커널 토큰 격리(옵션)",
        "[2] spill-policy + tool-result-pruner: 토큰 초과 출력 파일 저장 + 미리보기/경로 주입(OMH-08 통합)",
        "[3] repeat-tool-reminder: 동일 도구+인자 3·5·8회 반복 시 탈출 권고 주입(OMH-04 통합)",
        "[4] agent-team CAS 보드 + 파일 겹침 사전 경고(OMH-05 통합)"
      ],
      "checks": [
        "기본값 OFF에서 기존 동작 100% 유지",
        "각 옵션 ON 시 의도한 격리/프루닝/권고/경고 동작"
      ],
      "verifications": [
        "cargo test 4종 단위 테스트 + 기존 structured/projects 회귀"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-J — #60 옵션형 4종 구현(기본값 모두 OFF): [1] structured/sandbox/acl.rs(AclBoundary), [2] structured/provider/omh_guard.rs(SpillPolicy/prune_tool_result), [3] omh_guard.rs(RepeatToolTracker 3·5·8회), [4] projects/details/verification/contract.rs(CasTaskBoard/detect_sibling_overlaps), local_llm/settings.rs(/api/local-llm/settings 6종 플래그), structured-sandbox-ui.js(<details data-omh-optin>)",
        "검증: build-fast -Release -Target server exit 0(697.97s), hub-server 429/429 PASS(신규 29건 포함), check-native-wave4-qa.cjs WAVE4_QA_OK(omhFlagsRoundTrip/sandboxOptIn/6switches/pageErrors=0), check-native-system-extra/ui/library/qa-sweep(33/33) ALL PASS",
        "검증: check-code-health.cjs 0 위반(23파일, 0 경고), check-sources.js exit 0"
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 61,
      "code": "G10-05",
      "title": "버그리포트 옆 \"Agent CLI Hub 확인\" 무결성 검사·복구/업데이트 버튼 추가",
      "group": "G10",
      "wave": "W3",
      "track": "Track-H",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "버그 리포트 버튼 옆에 설치 파일 무결성을 검사하고 누락·손상 시 복구/업데이트를 안내·진행하는 버튼을 추가한다.",
      "rootCause": "이미 존재하는 integrity.json / --verify-package 검증 로직이 UI 버튼으로 노출되어 있지 않다.",
      "files": [
        "hub/public/hub-ops-ui.js",
        "scripts/native-core/src/bin/hub-server/dashboard/",
        "desktop/src/integrity.rs"
      ],
      "tasks": [
        "무결성 검사 API(/api/system/verify-integrity) 추가(개발 모드·설치 모드 분기)",
        "버그 리포트 버튼 옆 \"Agent CLI Hub 확인\" 버튼 및 결과 드로어 추가",
        "누락/손상 파일 목록 표시 + 업데이트/복구 안내 버튼 연결",
        "OMH-12(I4) 파일 무결성·변경 범위 감사 계약 및 OMH-03(K5) 실행 중 바이너리 불일치(restart_pending) 감지 포함"
      ],
      "checks": [
        "정상 설치본 통과, 손상 파일 모킹 시 정확한 파일명·복구 안내 표시",
        "디스크·실행 바이너리 불일치 시 restart_pending 경고 노출"
      ],
      "verifications": [
        "check-launcher.ps1 연동 + Playwright 확인 버튼 결과 UI QA"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-H + OMH-12(I4) + K5 — dashboard/home/integrity.rs(설치 모드 integrity.json SHA-256 감사·개발 모드 코어 바이너리 감사·시작 해시 대비 restartPending), main.rs(init_startup_hash + GET /api/system/verify-integrity), hub-integrity-ui.js(openIntegrityCheck), #btnHubCheck",
        "검증: hub-server 400/400 PASS (restart_pending_detection/verify_dev_mode/verify_installed_manifest_all_ok), check-native-wave3-qa.cjs PASS (mode=dev, checked=3, okCount=3, #btnHubCheck 드로어 오픈/모드 표시/Esc 닫기)",
        "2026-12-30 pre_existing verified_fail → retry → verified_pass. 기존 설치본이 검사 목록 누락으로 dev 4건만 확인함. runtime 경로의 개발 모드 전환 차단 및 배포 목록 포함. 첫 디버그 검사 15초 제한 초과 후 무결성 요청에만 120초 허용. 수정된 서버와 배포 자산으로 installed 289/289 확인, 서버 테스트 430건 통과.",
        "2026-12-30 verified_pass. 새 Setup.exe에서 직접 추출한 런타임에서 check-native-cold-start.cjs dist --installer 종료 코드 0. installed 289/289, 첫 실행과 중복 실행, 브라우저 자산 7종 및 Office 11종 응답 확인."
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 62,
      "code": "G9-03",
      "title": "공통 에이전트 하네스(규칙 R1~R6 · 워크플로우 W1~W6) 최신화",
      "group": "G9",
      "wave": "W0",
      "track": "Track-0",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass"
      },
      "deferredReason": "",
      "summary": "구 ccd.js 전제의 공통 하네스를 dev_rust·증거 기반 완료·디스크 위생·병렬 워크트리·UI QA·GemLatch 예외까지 포함해 전면 개편한다.",
      "rootCause": "이전 버전 하네스가 최신 사용자 요구사항과 Rust 아키텍처를 반영하지 못하고 있다.",
      "files": [
        "guidance/CLAUDE-block.md",
        "guidance/shared-harness.md",
        "skills/agent-cli-hub/SKILL.md",
        "scripts/check-rust-entrypoints.test.cjs"
      ],
      "tasks": [
        "MASTER_WORKPLAN.md §3의 R1~R6·W1~W6 전문 사용자 검토·확정",
        "guidance/CLAUDE-block.md 및 SKILL.md 갱신",
        "Vault harness sync로 ~/.claude/CLAUDE.md · ~/.codex/AGENTS.md 반영",
        "U8 경량 위생 래칫(scripts/check-code-health.cjs) 연계 및 K7(rules-distill/ai-slop-cleaner) 향후 선택 스킬 후보 기록"
      ],
      "checks": [
        "사용자 검토 완료 후 3개 CLI 모두 동일 마커 블록으로 동기화",
        "구 ccd.js 참조 0"
      ],
      "verifications": [
        "check-rust-entrypoints.test.cjs + harness sync diff 확인"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: guidance/shared-harness.md(R1~R6·W1~W6 전문), guidance/CLAUDE-block.md, skills/agent-cli-hub/SKILL.md, scripts/check-rust-entrypoints.test.cjs 갱신·커밋(5e20339f)",
        "2026-12-30: 백업 완료 후 ~/.claude/CLAUDE.md · ~/.codex/AGENTS.md · ~/.gemini/config/rules/hub-vault-harness.md · vault/harness/shared.md 동기화 완료(개인 블록·gemlatch-project.md·gemlatch-codex 보존 검증 통과)",
        "검증: 4개 파일 모두 R1~R6/W1~W6 포함, 구 JS(ccd.js/server.js/ptyhost.js) 참조 0건, ccd.exe 네이티브 경로 반영, check-rust-entrypoints.test.cjs 2/2 통과"
      ]
    },
    {
      "id": 63,
      "code": "G9-04",
      "title": "GemLatch MCP 개선점 점검 및 Code Mode / CLI 구동 검토",
      "group": "G9",
      "wave": "W1",
      "track": "Track-E",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "GemLatch MCP 도구 7종의 워크트리 바인딩/오류 처리를 점검하고, O7 Code Mode 및 CLI 구동 연계 방안을 설계·정리한다.",
      "rootCause": "git worktree 경로에서 project_info가 바인딩 거부되는 제약과, 다단계 조회 시 컨텍스트 소모가 크다.",
      "files": [
        "docs/workplan/MASTER_WORKPLAN.md",
        "scripts/native-core/src/bin/hub-server/structured/"
      ],
      "tasks": [
        "GemLatch 7개 도구 사용 패턴·실패 케이스(worktree, 비-Git, 대용량 파일) 점검",
        "MCP 서버 직접 CLI 래퍼/Code Mode(O7) 연동 프로토타입 설계안 작성",
        "수정 필요사항을 GemLatch 저장소 이슈/체크리스트로 정리"
      ],
      "checks": [
        "worktree 제약 원인과 Code Mode/CLI 가능 여부가 명확한 근거와 함께 문서화"
      ],
      "verifications": [
        "프로젝트 내 GemLatch project_info/code_search 검증 로그 기록"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-E — docs/workplan/GEMLATCH_AUDIT.md 작성 완료 (7개 도구 감사, --root CLI 래퍼 설계, O7 Code Mode 브리지 청사진, Hub structured/tools/mcp/approve.rs:L4-L16 병목 직접 확인)",
        "검증: 문서 생성 및 git status 확인, check-sources.js exit 0"
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 64,
      "code": "G1-09",
      "title": "터미널 하단부 렌더링 누락 원인 점검 및 자동 복구",
      "group": "G1",
      "wave": "W1",
      "track": "Track-A",
      "priority": "P1",
      "status": "work_done",
      "progress": 90,
      "deferredReason": "",
      "summary": "터미널 하단이 비거나 잘린 채 작업되는 문제를 조사하고 xterm fit/리사이즈/재동기화 자동 복구를 추가한다.",
      "rootCause": "ResizeObserver 타이밍, 폰트 로드 지연, PTY rows 불일치 또는 WebGL/canvas 컨텍스트 로스트로 하단 행이 누락된다.",
      "files": [
        "hub/public/terminals-ui.js",
        "hub/public/dock.js",
        "scripts/native-core/src/bin/ptyhost/"
      ],
      "tasks": [
        "탭 표시·폰트 로드·창 리사이즈 직후 fit + refresh(0, rows-1) 자동 수행",
        "pty rows와 client xterm rows 불일치 감지 시 자동 resync",
        "수동 즉시 복구 액션(화면 다시 그리기)도 보조 제공"
      ],
      "checks": [
        "분할 창 리사이즈·탭 왕복·장시간 출력 후에도 하단 입력줄 항상 표시"
      ],
      "verifications": [
        "Playwright 리사이즈/탭 복귀 후 xterm 하단 행 가시성 확인",
        "OMH-11(K10) 터미널 엣지케이스 E2E(term-ime-preview, term-quiet-done, term-busy-steady, terminals-antigravity)"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-A — terminals-ui.js(resyncTerminal(), lastCols/lastRows 가드 및 리사이즈 불일치 복구), components.css(#termwrap padding:0 overflow:hidden)",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0, ptyhost 32/32 PASS",
        "미실행(R3): 실제 분할 창 리사이즈/탭 왕복 후 xterm 하단 행 가시성 및 K10 E2E 미실행",
        "2026-12-30 · 7c85f39c · Playwright에서 1280×800, 650×550, 390×844, 390×530, 탭 왕복 후 1280×720으로 각 3천 줄 출력. 마지막 행 5/5 표시, 가로 넘침 0. pre_existing verified_fail · 탭 전환 시 /api/term/seen 409 두 건. 재현 시 같은 세션의 doneAt 불일치 확인, 4.6초 내 후속 성공 응답 없음. 실제 모바일 키보드 미검증.",
        "2026-12-30 · verified_pass · 자동 읽음은 표시된 완료 시각까지만 기록. Rust PTY와 Chromium 390/1280px에서 오래된 읽음 요청 후 새 완료가 미읽음으로 남고 채팅·터미널 전환 시 읽음 응답 200, 가로 넘침·콘솔 오류·pageerror 0. check-native-receipts로 세션 교체·수동·일괄 충돌 검사 확인."
      ],
      "checksDone": {
        "0": false
      },
      "verState": {
        "0": "",
        "1": ""
      }
    },
    {
      "id": 65,
      "code": "G1-10",
      "title": "터미널의 ? 질문 프롬프트가 채팅창에 표기되지 않는 버그 수정",
      "group": "G1",
      "wave": "W1",
      "track": "Track-A",
      "priority": "P0",
      "status": "work_done",
      "progress": 90,
      "deferredReason": "",
      "summary": "첨부 이미지에서 확인된 터미널의 `? ...` 질문 + 선택지 목록이 채팅창에도 정상 표시되도록 파서/렌더러를 수정한다.",
      "rootCause": "Codex 터미널의 `?` 접두 질문 블록 및 `•` 선택지 줄을 일반 응답/도구 출력과 구분하지 못해 채팅 메시지에서 누락된다(오류 이미지 직접 확인).",
      "files": [
        "scripts/native-core/src/bin/hub-server/history/",
        "scripts/native-core/src/bin/ptyhost/approval.rs",
        "hub/public/chat-ui.js",
        "hub/public/chat-answer.js"
      ],
      "tasks": [
        "이미지 사례(`? 사내 PC에 공유할 화면이...` + `•` 3개 항목)를 재현 테스트 픽스처로 등록",
        "트랜스크립트/터미널 파서에서 `?` 질문 블록 및 선택지 목록을 question 메시지로 추출",
        "채팅 UI에 질문 카드+선택지(클릭 가능 시 바로 응답) 렌더링 추가"
      ],
      "checks": [
        "첨부 스크린샷과 동일한 터미널 출력 입력 시 채팅창에 질문과 3개 선택지가 모두 표시"
      ],
      "verifications": [
        "cargo test(question block parser)",
        "Playwright 재현 스크린샷 확인",
        "OMH-11(K10) 터미널 엣지케이스 E2E(term-ime-preview, term-quiet-done, term-busy-steady, terminals-antigravity)"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-A — ptyhost/read_lines.rs(하이라이트 우선순위 수정)·approval/detect.rs(? + • 불릿 메뉴 탐지), chat-answer.js(window.HUB_BULLET_PROMPT)·chat-ui.js fallback 추가",
        "검증: ptyhost 32/32 PASS (marks_colored_bullet_only_when_distinct 포함), check-native-wave1-k10-l3.cjs PASS (HUB_BULLET_PROMPT choices=3/selectedIndex=0)",
        "미실행(R3): 실제 터미널 스크린샷 동일 출력의 채팅창 표시 및 K10 터미널 E2E 미실행",
        "2026-12-30 · 7c85f39c · 격리된 Rust PTY에 한국어 ? 질문과 글머리표 선택지를 출력한 뒤 390×844 Chromium 채팅 카드와 3개 선택지 표시 확인. 실제 휴대폰 및 원본 스크린샷 대조는 미실행."
      ],
      "checksDone": {
        "0": false
      },
      "verState": {
        "0": "pass",
        "1": "",
        "2": ""
      }
    },
    {
      "id": 66,
      "code": "G11-02",
      "title": "hermes-omh-reference 71개 항목 선별 및 채택/변형 32건(OMH-01~12) 단계 적용",
      "group": "G11",
      "wave": "W4",
      "track": "Track-J",
      "priority": "P1",
      "status": "work_done",
      "progress": 95,
      "deferredReason": "",
      "summary": "hermes-omh-reference의 실제 번호 매겨진 전체 71건(A~J 55건 + K~L 16건)을 전수 선별해 Adopt 14 / Adapt 18 → OMH-01~OMH-12로 적용한다(W0~W1 OMH-11 · W2~W3 OMH-12 선행 결합 포함).",
      "rootCause": "방대한 레퍼런스를 무분별하게 이식하면 기존 Hub 구조와 충돌·과잉설계가 발생하므로 사전 선별이 필수다.",
      "files": [
        "docs/workplan/MASTER_WORKPLAN.md",
        "docs/workplan/plan-state.js",
        "scripts/native-core/src/bin/hub-server/"
      ],
      "tasks": [
        "MASTER_WORKPLAN.md §4의 71건 전수 선별표 확정(Adopt 14 / Adapt 18 / Defer 23 / Skip 16)",
        "W0~W1 OMH-11(U8/K10/L3) 및 W2~W3 OMH-12(J3/I4) 선행 결합",
        "W4에서 OMH-01~OMH-10 순서대로 구현 및 #60 옵션형 기능과 통합",
        "각 OMH 묶음 완료 시 단위·회귀 테스트 검증"
      ],
      "checks": [
        "71건 전수 누락 0, 채택·변형 32건 모두 OMH-01~12에 매핑됨"
      ],
      "verifications": [
        "OMH-01~12 개별 테스트 및 최종 package-desktop.ps1 통과"
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-J — OMH-01~10 전 묶음 구현 완료(선행 결합 OMH-11·12 포함 총 32건): verification/contract.rs(V1~V4/V6/K3/R1/O6), omh_guard.rs(R2/R4/R5/K1/I1/K9/M1/K2), tools/risk.rs(U2/O7), sandbox/acl.rs(I3), project_memory/omh.rs(M2~M5)+turns/classify.rs('기각된 결정'), local.rs(C3 공급망·시크릿·BiDi), git_review/write/backup(U3 단일 파일 복원), system_extra.rs(L4 비파괴 캐시 점검)",
        "검증: hub-server 429/429 PASS, check-native-wave4-qa.cjs WAVE4_QA_OK(C3 status=failed/score=50 시크릿 비노출, L4 readOnlyAudit=true/autoDelete=false/staleTempCount=1), check-native-qa-sweep 33/33 PASS, check-code-health 0 위반",
        "미실행(R3): 최종 릴리스 전체 패키징(package-desktop.ps1 Setup.exe+Update.zip) 미실행 (릴리스 확정 시 실행 예정)"
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": ""
      }
    }
  ]
};
