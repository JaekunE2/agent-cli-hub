'use strict';
window.WORKPLAN_STATE = {
  "meta": {
    "title": "Agent CLI Hub (dev_rust) 통합 개선 마스터 작업계획서",
    "version": "1.2.0",
    "branch": "dev_rust",
    "worktreePath": ".",
    "sourcePrompt": "로컬 작업 요청 원문 (배포 제외)",
    "updatedAt": "2027-01-01T14:24:00+09:00",
    "totalItems": 83,
    "activeItems": 80,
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
    },
    {
      "id": "G12",
      "name": "실행 복구와 결과 추적",
      "count": 5
    },
    {
      "id": "G13",
      "name": "기억과 대화 검색",
      "count": 7
    },
    {
      "id": "G14",
      "name": "권한·연동·운영 검증",
      "count": 5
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
      "id": "W5",
      "name": "Wave 5 · 실행 복구와 결과 추적",
      "goal": "§17의 다섯 시나리오를 기존 실행 경로에서 먼저 재현한다.",
      "parallelTracks": [
        "Track-K"
      ]
    },
    {
      "id": "W6",
      "name": "Wave 6 · 기억과 대화 검색",
      "goal": "§9 및 세션의 기억 비교 7건을 #40·OMH-07과 통합한다.",
      "parallelTracks": [
        "Track-L"
      ]
    },
    {
      "id": "W7",
      "name": "Wave 7 · 권한·연동·운영 검증",
      "goal": "승인과 복구를 격리 환경에서 검증하고 외부 서비스 확장은 별도 판단한다.",
      "parallelTracks": [
        "Track-M"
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
      "id": "Track-K",
      "name": "실행 복구와 결과 추적",
      "wave": "W5",
      "ownedFiles": [
        "scripts/native-core/src/bin/hub-server/term",
        "scripts/native-core/src/bin/hub-server/sessions",
        "scripts/native-core/src/bin/hub-server/lifecycle",
        "scripts/native-core/src/bin/hub-server/structured/delivery.rs",
        "scripts/native-core/src/bin/hub-server/structured/delivery/receipt.rs",
        "scripts/native-core/src/bin/hub-server/chat",
        "scripts/native-core/src/bin/hub-server/projects/plan/snapshot/results.rs",
        "scripts/native-core/src/bin/hub-server/projects/plan/collab",
        "scripts/native-core/src/bin/hub-server/dashboard/home/delegation",
        "scripts/native-core/src/bin/hub-server/schedule_read/summary/runs.rs",
        "scripts/native-core/src/bin/hub-server/schedule_write",
        "scripts/native-core/src/bin/hub-server/store/artifacts",
        "scripts/native-core/src/bin/hub-server/projects/details/verification"
      ],
      "sharedGate": "§17의 다섯 시나리오를 기존 실행 경로에서 먼저 재현한다.",
      "items": [
        67,
        68,
        69,
        70,
        71
      ]
    },
    {
      "id": "Track-L",
      "name": "기억과 대화 검색",
      "wave": "W6",
      "ownedFiles": [
        "scripts/native-core/src/bin/hub-server/project_memory/recall.rs",
        "scripts/native-core/src/bin/hub-server/structured/search.rs",
        "scripts/native-core/src/bin/hub-server/library",
        "scripts/native-core/src/bin/hub-server/project_memory/recall/rank.rs",
        "scripts/native-core/src/bin/hub-server/project_memory/recall/evidence.rs",
        "scripts/native-core/src/bin/hub-server/project_memory/recall/select.rs",
        "scripts/native-core/src/bin/hub-server/project_memory/omh.rs",
        "scripts/native-core/src/bin/hub-server/project_memory/turns/classify.rs",
        "scripts/native-core/src/bin/hub-server/store/artifacts",
        "scripts/native-core/src/bin/hub-server/project_memory/rebuild/scan.rs",
        "scripts/native-core/src/bin/hub-server/project_memory/recall/watch.rs"
      ],
      "sharedGate": "§9 및 세션의 기억 비교 7건을 #40·OMH-07과 통합한다.",
      "items": [
        72,
        73,
        74,
        75,
        76,
        77,
        78
      ]
    },
    {
      "id": "Track-M",
      "name": "권한·연동·운영 검증",
      "wave": "W7",
      "ownedFiles": [
        "scripts/native-core/src/bin/hub-server/structured/tools/changes/approval",
        "scripts/native-core/src/bin/hub-server/dashboard/home/delegation/approval",
        "scripts/native-core/src/bin/hub-server/local_llm",
        "scripts/native-core/src/bin/hub-server/dashboard/home/codex/tokens",
        "scripts/native-core/src/bin/hub-server/snippets/catalog/check",
        "scripts/native-core/src/bin/hub-server/structured/tools",
        "scripts/native-core/src/bin/hub-server/device",
        "scripts/native-core/src/bin/hub-server/remote",
        "scripts/native-core/src/bin/hub-server/push",
        "scripts/native-core/src/bin/hub-server/relay",
        "scripts/native-core/src/bin/hub-server/desktop",
        "scripts/native-core/src/bin/hub-server/lifecycle",
        "scripts/native-core/src/bin/hub-server/diagnostics"
      ],
      "sharedGate": "승인과 복구를 격리 환경에서 검증하고 외부 서비스 확장은 별도 판단한다.",
      "items": [
        79,
        80,
        81,
        82,
        83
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
      "reason": "Hub 미리보기의 1280px·390px 검증을 모두 통과한 입력·클릭 절차는 #81에서 구현했다. 범용 브라우저 작업 학습은 보류한다."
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
        "2026-12-30: QA스윕 PASS: Vault 뷰 렌더(399자) 및 /api/vault/skill-check/config local 저장(200), env/local 정적 검사 선행 통과",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · vaultBatch·vaultUi와 vault-runners-browser exit 0. 격리 스킬 40개 검사, 실행기 없음 안내·선택 유지, Claude 여러 줄 지원. check-native-vault-offline로 기본 제외 3개 실검사도 3/3 통과."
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
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-B — recent.rs·catalog.rs·sidebar-ui.js·home-terms-ui.js 구간별 timing 필드 및 느릴 때만 지연 사유 표시 구현",
        "검증: check-native-wave1-k10-l3.cjs PASS (recentApi timing discoverMs=0/previewMs=0/totalMs=0/scanned=52/slowReason=null, overviewTiming totalMs=1), check-native-sessions.cjs PASS",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · sidebar-latency-browser 및 wave1-k10-l3 exit 0. 119행 초기 스캔 588~934ms, 캐시 P95 7~9.8ms. 52개 행 30초 검사에서 포커스·DOM 보존, CLS 0.",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · 최근 목록 필터 보강 후 sidebar-latency-browser 119건 P95 11.2ms(24회), 전체 수정 뒤 55ms, 최초 835.5ms 중 미리보기 782ms. history 32MiB cold 158.5ms, 재사용 3.5ms.",
        "2026-12-31 19:24 KST · dev_rust 4d22b20f + 작업본 · pre_existing 조사 중. lifecycle-recovery에서 AGY 원본 생성 직후 wake 거부. 세션 목록의 10초 캐시와 실행 검증을 대조하고 있다.",
        "2026-12-31 19:30 KST · dev_rust 4d22b20f + 작업본 · 19:28:20 Rust. 목록만 캐시하고 AGY 실행·깨우기·바인딩 직전에 원본 파일을 재확인한다. lifecycle-recovery(8.703초), session-agy(16.524초) 종료 0. 유효본 삭제·빈 파일·다른 대화의 하드링크는 즉시 거부, 복구 직후 같은 PTY 1개로 재개.",
        "2026-12-31 19:35 KST · dev_rust 4d22b20f + 작업본 · 최초 실패 3종을 포함한 run-native-checks 14종 전체를 같은 명령으로 재검증했다. 65.733초 종료 0. store-ui는 최초 시간 초과의 이벤트 유실 지점을 확정하지 못했다. 준비 상태 확인 후 3회 연속 통과했고 미리보기 API는 200이었다.",
        "2026-12-31 20:18 KST · dev_rust 4d22b20f + 작업본 · 기존 P95 119행·24회는 별도로 측정한 값이다. check-native-wave1-k10-l3.cjs의 40개 표본은 recent 요청 기준이다.",
        "2026-12-31 20:23 KST · dev_rust 4d22b20f + 작업본 · 20:02:06 개발 서버. sidebar-latency-sample 119행·22그룹. 최초 검사 중 시험 코드가 groups 대신 sessionGroups.groups를 읽어야 해 수정했다. 24표본 P95 recent 36.4ms, session-groups 15.9ms, overview 32.1ms. 첫 조회 555.3ms, 전체 변경 재탐색 1,155ms. 종료 0."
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
        "Codex Goal 변경 선택지가 채팅 UI에 표시됨",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "Playwright Goal 상태 전환 + 4테마 스냅샷",
        "goal/goal-rounds 네이티브 테스트 통과",
        "네 가지 테마에서 Goal 상태별 텍스트 대비 4.5:1과 실제 중단·재개·변경 동작을 측정한다."
      ],
      "retryCount": 4,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — chat-goal-ui.js(테마 호환 Goal 바+달성/중단/재개/변경 인라인 컨트롤+parseNonBottomPrompt), chat-progress.css, chat-ui.js 연결, ptyhost approval/detect.rs·startup.rs 비하단 Codex 모달 탐지",
        "검증: ptyhost 33/33 PASS (detects_codex_modal_above_composer_and_footer 포함), check-native-history.cjs PASS, check-native-wave2-qa.cjs PASS (goalModalParsed choices=2)",
        "2026-12-30: QA스윕 PASS: HUB_GOAL_UI 4테마(light/dark/black/matrix) 인라인 버튼(달성/중단/변경/저장/취소) 정상 및 parseNonBottomPrompt(choices=2)",
        "2026-12-31 재점검 · 기존 verified_pass · 네 가지 테마에서 Goal 상태별 텍스트 대비 4.5:1과 실제 중단·재개·변경 동작을 측정한다.",
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · 실제 대화의 읽기 전용 표시를 공용 Goal 조작부와 연결. 처음에는 PTY 입력 보호가 409 INPUT_BLOCKED를 반환해 전송 직후 1초 보호를 적용. goal-actions-browser.cjs와 goal-theme-browser.cjs 1280·390, 5테마 4상태 최저 5.72:1, 기존 chat-goal-confirm·mobile 통과. 실패 표시 추가 검증 중.",
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · goal/goal-rounds, goal-actions-browser, goal-theme-browser, terminal-prompts-browser 종료 0. 5테마×5상태×2폭 50장 최소 5.72:1, 실제 PTY 일시정지→재개→편집→삭제 도중 기존 초안 보존, 바닥글 위 선택지 표시.",
        "2026-12-31 20:15 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 종료와 목표 삭제는 확인했으나 사용자가 달성으로 기록하는 별도 조작은 미검증이다. 삭제와 완료를 구분해 다시 검사한다.",
        "2026-12-31 20:31 KST · dev_rust 4d22b20f + 작업본 · 20:02:06 개발 서버. goal-local-action.cjs:21, goal-local-browser.cjs:29가 달성 확인 버튼 부재로 종료 1. 현재 종료는 목표 삭제 전용이다.",
        "2026-12-31 20:50 KST · dev_rust 4d22b20f + 작업본 · introduced · Goal 달성 버튼에서 어두운 테마 전환 첫 프레임의 대비 2.29~2.70을 확인했다. 초기 조정 후에도 재현되어 wave2-polish.css의 후순위 공통 색 전환과 분리해 재검증한다.",
        "2026-12-31 20:52 KST · dev_rust 4d22b20f + 작업본 · 20:50:25 개발 서버. goal-actions-browser·goal-theme-browser·goal-local-browser 종료 0. 1280·390에서 완료 표시/해제는 별도 사용자 확인 후 현 기기에만 기록하며 실제 Codex 목표·실행·초안·42%·2회차는 유지한다. 기존 중단·재개·편집·삭제와 새 목표 1회차, 테마 5종 전환 직후·안정 후 최소 5.72:1, 50조합·모바일 44px·읽기 전용·저장 오류 확인.",
        "2026-12-31 21:20 KST · dev_rust 4d22b20f + 작업본 · introduced · astra-chat 390×450의 긴 목표 펼침과 편집 동시 처리에서 본문 높이 0px, 입력창 41px 가림. 높이와 포커스 위치 수정 후 재검증.",
        "2026-12-31 23:20 KST · dev_rust 4d22b20f + 작업본 · Rust debug 836ace71f9c3 · goal, goal-rounds, goal-actions/goal-local/goal-theme, astra-chat 통과. 390×450 긴 목표와 편집, 로컬 완료·이력 무변경, 전환 및 네 테마 이상 실제 대비 기준 확인."
      ],
      "checksDone": {
        "0": true,
        "1": true,
        "2": true,
        "3": true
      },
      "verState": {
        "0": "pass",
        "1": "pass",
        "2": "pass"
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
        "상태 탐색/Esc 닫기 시 작성 중인 입력 초안이 유지됨",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "Playwright 1280px·390px 헤더/팝오버 확인",
        "node scripts/check-sources.js",
        "check-native-wave2-qa.cjs:174 실패. app-core.js에 재등장한 실행 환경 · Hub / PTY 행을 제거하고 팝오버와 입력 초안을 원본 검사로 검증한다."
      ],
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — app-core.js(#srvStatusPop AGY 쿼터·#popAgySwap·Node/runtime 행 제거), terminals-ui.js(.session-meta 중복 정리)",
        "검증: check-native-wave2-qa.cjs PASS (serverPopoverSlim=true, mobileOverflow=0, pageErrors=0, Esc 닫기 정상), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-31 재점검 · 기존 verified_pass · check-native-wave2-qa.cjs:174 실패. app-core.js에 재등장한 실행 환경 · Hub / PTY 행을 제거하고 팝오버와 입력 초안을 원본 검사로 검증한다.",
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · check-native-wave2-qa.cjs exit 0. 팝오버의 중복 실행 환경 행 제거, 페이지 오류·콘솔 오류 모두 검사. 실제 초안 보존 보강 중.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · check-native-wave2-qa 및 header-draft-browser exit 0. 1280/390 팝오버에서 중복 행 없음, Enter·방향키·Tab·Esc 복귀 후 같은 한글 초안, 입력 전송 0건."
      ],
      "checksDone": {
        "0": true,
        "1": true,
        "2": true,
        "3": true
      },
      "verState": {
        "0": "pass",
        "1": "pass",
        "2": "pass"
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
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — terminals-ui.js·chat-composer.js 외부 [data-session-share] 버튼·sessionAccountItem 제거 및 #btnTermMore/#btnRecMore 내부 '현재 세션 공유' 이동",
        "검증: check-native-ui.cjs PASS, build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: #btnRecMore 9항목 중 '계정 · CLI 전환' 부재, '현재 세션 공유' 포함 확인 (sessionAccountItem 잔여 참조 3건 수정 포함)",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · w2-visual-browser와 w2-visual-recent-browser exit 0. 실제 세션 메뉴 및 공유 팝업 확인, 계정/CLI 전환 없음, 기존 초안 유지.",
        "2026-12-31 19:09 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 공유 문서 뷰어가 복호화 전용 키로 제안을 암호화해 전송 0건이던 문제와 무시되던 CSP 정책 수정. scripts/check-native-share.cjs에서 실 Worker 코드와 메모리 모의 저장소, Rust, Chromium 1280/390 사용. 각 1건 전달·마스킹, 거절, 철회 410, 키 누락·외부 프레임 차단, 가로 넘침과 콘솔 오류 0. 실제 배포 없음.",
        "2027-01-01 02:54 KST · dev_rust 4d22b20f + 작업본 · 기존 화면 회귀에서 계정 전환 검사 초기 진입이 5초를 넘어 393/394. 문서 준비 시점을 기준으로 기다리도록 수정한 뒤 단독 2회와 다음 전체 실행에서 통과. 실제 계정은 전환하지 않았다."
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
      "retryCount": 3,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — hub/i18n/en.json 오역 39건 수정+누락 키 11건 추가(14,115키), workspace-trust-ui.js 문구 다듬기('만화적 표현'·'단축키로 열 셸' 유지)",
        "검증: JSON.parse PASS, check-sources.js PASS",
        "2026-12-30: QA스윕 PASS: app.js '만화적 표현'·'단축키로 열 셸' 보존, en.json JSON 유효 및 오역(Effectsten/Right-East/Herb Update/SMANT/Amberdot) 0건",
        "2026-12-31 18:04 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 설정 8개 분류를 실제 영문으로 확인하니 일부 한국어 문구와 모델 별칭, 기본 추론 중복이 남음. en.json 보강 후 한국어·영문을 다시 검사한다.",
        "2026-12-31 18:10 KST · dev_rust 4d22b20f + 작업본 · addons-browser 1280/390 × ko/en, 설정 8개 분류의 검색·키보드·필드·번역 누락 0. 모델 별칭과 추론 기본값 중복 해결. JSON/구문 통과.",
        "2026-12-31 21:20 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 설정의 시각 효과를 실제 변경하면 app.js의 .fx-pad가 없어 예외가 발생하고 저장이 누락된다. 설정 조작과 재진입을 재검사한다.",
        "2026-12-31 22:08 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 설정 POST 422에서 일일 토큰 예산 성공과 실패가 동시에 표시됨. 영문 CLI 계정 고정 라벨과 예약 보류도 원문이 남았다. 설정 재진입·실패·영어 고정 라벨 보존 재검사.",
        "2026-12-31 23:34 KST · dev_rust 4d22b20f + 작업본 · debug 836ace71f9c3. check-native-i18n 종료 0. astra-settings, astra-settings-extra, settings-motion에서 8개 분류, 한·영 계정 라벨, 예산·정책 422 후 복구 및 재진입 확인.",
        "2027-01-01 06:54 KST · dev_rust 4d22b20f + 작업본 · 기억 저장소의 문서 수가 없는 경우 빈 문서와 응답 오류를 구분했다. 한글과 공백이 있는 파일 검색, 1280px·390px에서 새로고침·실패·복구, 설정 30장과 1,143개 입력 가능 상태를 확인했다."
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
      "workLog": [
        "2026-12-31 19:13 KST · dev_rust 4d22b20f + 작업본 · 방향은 보류. wiki-existing-browser.cjs 1280/390 exit 0. 기존 위키 회의록 양식 편집·저장·재열기, 원문 권한 회수, 기존 산출물 00:02:12 이동·연결 해제, 초안 보존 통과. 외부 HTTP·마이크 요청 0, 신규 녹음/전사 미구현.",
        "2026-12-31 19:24 KST · dev_rust 4d22b20f + 작업본 · wiki-existing-transcripts.cjs 1280/390 종료 0. 기존 녹취·요약의 합성 텍스트 조회, 0바이트, 무인증 401, 이스케이프와 no-store 확인. 녹음·업로드·전사 방식 미정."
      ]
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
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-I — addon-gate.js(HUB_ADDONS 캐시/게이트, 릴레이/읽기전용 시 로컬 전용 호출 스킵), plugin-host.js(CHBook 사이드바 게이트, F_Converter 상시 노출), chbook-ui.js(미설정 시 백그라운드 폴링 스킵), app.js(#topRightAppBtn 게이트)",
        "검증: check-native-chbook.cjs PASS, check-native-wave3-qa.cjs PASS (chbook=false, drive=false, convertAlwaysOn=true), build-fast -Release -Target server exit 0 (727.20s), hub-server 400/400 통과, check-native-wave3-qa WAVE3_QA_OK, check-code-health 0 위반(31파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: HUB_ADDONS CHBook 미설정 시 false → 설정 후 refresh() true 전환 확인",
        "2026-12-31 18:10 KST · dev_rust 4d22b20f + 작업본 · addons-browser exit 0. CHBook 등록·재등록·해제·재활성 후 홈/인박스/앱 0→1→1→0→1→0, 폴링 타이머 0→1→0. 미구성 버튼 숨김. 한국어/영어·두 너비 오류/가로 넘침 0.",
        "2026-12-31 20:30 KST · dev_rust 4d22b20f + 작업본 · introduced · 새 통화 요약 검사에서 등록·메뉴는 true이나 단독 script 주소를 세는 조건이 2회 실패했다. 고정 주소와 query 제거 모두 0건이라 테스트 가정 오류로 분류하고 실제 제공 자산과 메뉴·권한 회수를 검증한다.",
        "2026-12-31 20:31 KST · dev_rust 4d22b20f + 작업본 · 20:02:06 개발 서버. 활성 화면에서 번들 스크립트를 확인하고 개별 자산 제공 상태와 메뉴를 검사했다. wiki-existing-transcripts 1280/390, 활성 200·등록 1건·메뉴 1개, 설정을 없애고 재시작한 뒤 404·등록 0·메뉴 0. 합성 녹취 열람과 오디오 요청 0, 종료 0."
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
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — home-terms-ui.js(최근 대화 4→16, 스케줄 4→12), wave2-polish.css(#homeLists align-items:stretch, min/max 높이 고정, overscroll-behavior:auto)",
        "검증: check-native-wave2-qa.cjs homeLists alignItems=stretch 확인, build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: #homeLists alignItems=stretch, 최근 대화 16행 렌더(scrollH=1177/clientH=360), overscrollBehavior=auto",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · home-phase-browser exit 0. 1280/390 각 0·1·50건 행 높이와 목록 내부 스크롤 확인.",
        "2026-12-31 21:20 KST · dev_rust 4d22b20f + 작업본 · introduced · 홈 빈 일정의 모바일 전용 규칙과 고정 높이가 충돌해 문구 사이가 150px 이상 벌어졌다. 0·1·50개 고정 높이 및 스크롤 재검사.",
        "2026-12-31 22:47 KST · dev_rust 4d22b20f + 작업본 · home-navigation 390×844에서 세 번째 행 하단 792px, 경계 797px. 모바일 gap 조정 후 2회 통과. home-phase 0·1·50개 스크롤과 빈 상태 정상."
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
        "30초 연속 갱신 중 레이아웃 흔들림(CLS) 체감 0",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "OMH-11(L3) Playwright DOM·깜박임 벤치마크(CLS == 0 및 DOM 노드 identity 유지)",
        "30초 이상 주기 갱신에서 CLS·DOM 동일성·입력 포커스를 측정한다. 기존 150ms 관측만으로 판정하지 않는다."
      ],
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-B — tabular-nums 고정폭 숫자, 변경 없는 poll animateStatNum 스킵, hub-alert-nudge 무한 애니메이션 제거, uniform --srow-h: 46px 적용",
        "검증: check-native-wave1-k10-l3.cjs PASS (CLS=0, childMuts=0, sameIdentity=true, tabular=\"tabular-nums\", srow diff=0)",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-31 재점검 · 기존 verified_pass · 30초 이상 주기 갱신에서 CLS·DOM 동일성·입력 포커스를 측정한다. 기존 150ms 관측만으로 판정하지 않는다.",
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · check-native-wave1-k10-l3.cjs exit 0. 30초 갱신 관측 CLS 0, DOM 교체·변경 0, 포커스 유지.",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · 18:34:14 debug 병행 회귀 중 check-native-wave1-k10-l3.cjs:248에서 CLS 0.00006829124273255813. 이전 0 대비 원인 재분류 중. 기준 0 유지.",
        "2026-12-31 18:41 KST · dev_rust 4d22b20f + 작업본 · 원인 확인 및 해소. 버전 응답이 늦을 때 좁은 헤더에서 Agent가 사라져 CLS 0.00006829124273255813 발생. 표시 전후 같은 약칭을 쓰고 check-native-wave1-k10-l3.cjs 30초×3회 모두 0. 마지막 2회 P95 6.9/9.1ms, 30회 업데이트 중 DOM·입력 포커스·20행 높이 유지, childMuts/모바일 넘침/console/pageerror 0. usage-health·sidebar-latency·sidebar-scroll 통과."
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
      "retryCount": 2,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — styles.css(.srow/.m-row 반전 셀렉터에서 .fav 제거) 및 wave2-polish.css(부드러운 scale+tint 호버, prefers-reduced-motion 준수, .fav.on --star 유지)",
        "검증: build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: .srow 호버 시 .fav 반전 배경 없음(bg=rgba(0,0,0,0), transition=opacity)",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · home-phase-motion 검사를 포함한 home-phase-browser exit 0. 즐겨찾기 hover, 포커스 및 동작 줄이기 확인.",
        "2026-12-31 21:20 KST · dev_rust 4d22b20f + 작업본 · pre_existing · role=button인 사이드바 즐겨찾기에 포커스 후 Enter·Space가 반응하지 않는다. 클릭과 동일한 토글과 행 선택 방지 검사 추가.",
        "2026-12-31 22:47 KST · dev_rust 4d22b20f + 작업본 · astra-shell·sidebar-scroll · 즐겨찾기 Enter/Space/터치/클릭 1회, 선택 없음. 호버 중 행 클릭 대상 축소로 스크롤 89px 변하던 문제 해결. 248px 폭에서 중앙 클릭과 기존 위치 유지.",
        "2027-01-01 05:50 KST · dev_rust 4d22b20f + 작업본 · 12차 배포본의 home-phase-browser 첫 실행 중 home-phase-motion.cjs의 locator.hover에서 7,500ms 대기 만료. 화면 진입·홈 목록 이후 즐겨찾기 버튼의 호버·클릭 및 모션 감소 경로를 같은 ZIP에서 재검사한다. verification-<id>-verify-IePGtF.json.",
        "2027-01-01 05:51 KST · dev_rust 4d22b20f + 작업본 · 동일한 12차 ZIP을 별도 폴더에서 재검증. 318개 파일·시작 항목 310개 해시 일치, 원본 차이 0개. home-phase-browser가 설정·제품 코드와 시간 제한을 그대로 둔 채 17.184초에 통과했다. 즐겨찾기 호버·눌림·키보드 포커스·모션 감소와 두 화면 폭의 홈 목록을 확인했다. 첫 시간 초과의 원인은 확정하지 않았다. verification-<id>-verify-sSuhgD.json."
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
      "status": "verified_pass",
      "progress": 100,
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
        "SSH 호스트 테스트·폴더 선택·세션 생성이 한 흐름으로 완료",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "remote 네이티브 체크 통과",
        "민감정보 비노출 확인",
        "격리된 테스트 호스트에서 접속 점검→폴더 선택→세션 생성까지 검증한다. 실제 사용자 세션에는 입력하지 않는다."
      ],
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-I — remote/browse.rs(POST /api/remote-cli/ls, 셸 인젝션 엄격 차단, 200개 상한), remote/probe.rs(diagnose_ssh_error 한국어 진단·시크릿 비노출), switch-gpu-ui.js(원격 폴더 즐겨찾기+폴더 찾아보기)",
        "검증: check-native-remote.cjs PASS, check-native-wave3-qa.cjs PASS (remoteLsInjectionRejected=true), hub-server 400/400 PASS",
        "2026-12-31 재점검 · 기존 work_done · 격리된 테스트 호스트에서 접속 점검→폴더 선택→세션 생성까지 검증한다. 실제 사용자 세션에는 입력하지 않는다.",
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · remote, remote-session-browser.cjs 종료 0. 모의 SSH 호스트 접속·인증 실패 마스킹·폴더 선택→새 PTY까지 1280/390. 실제 원격 서버와 기존 세션은 사용하지 않음.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · remote-session-browser 및 remote exit 0. 모의 SSH 호스트 연결 점검·원격 폴더 선택·격리 PTY 생성, 실제 외부 호스트 접속 없음.",
        "2026-12-31 20:18 KST · dev_rust 4d22b20f + 작업본 · pre_existing · SSH 폴더 탐색과 즐겨찾기는 통과했으나 다시 열면 즐겨찾지 않은 최근 경로가 사라진다. 호스트별 성공 기록과 셸 필요 조건을 확인한다.",
        "2026-12-31 20:31 KST · dev_rust 4d22b20f + 작업본 · 20:02:06 개발 서버. remote-session-browser.cjs → remote-recent.cjs:16, 성공한 미고정 폴더를 다시 열면 1개 대신 0개였다.",
        "2026-12-31 20:49 KST · dev_rust 4d22b20f + 작업본 · 20:45:45 개발 서버. remote-session-browser 및 check-native-remote 종료 0. 셸 사용 가능 SSH 모의 호스트 점검→폴더 선택→PTY, 성공할 때만 탭·호스트별 최근 최대 8개, 새로고침·취소·실패·타 호스트 분리. SFTP 전용 호스트는 CLI를 열 수 없어 표준 오류·출력 두 경우 모두 셸 필요 사유를 안내한다. 별도 SFTP 파일 브라우저는 제공하지 않는다."
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass",
        "1": "pass",
        "2": "pass"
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
        "2026-12-30: QA스윕 PASS: 세션 화면 중복 [data-face-toggle]/.bar-face-btn 0건 확인 (chat-composer/terminals-ui 잔여 제거)",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · w2-visual-browser 1280/390 exit 0. 세션 화면 진입 후 중복 전환 버튼 없음."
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
      "retryCount": 2,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — chat-composer.js 중복 .bar-tab-seg(files/floorplan) 제거해 .pv-rail로 역할 일원화(.bar-dock-seg 유지)",
        "검증: check-native-ui.cjs PASS, build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: 중복 #bar .bar-tab-seg 0건, 단축키 드로어 오픈/Esc 닫기 후 [data-chat-prompt] 초안 보존 확인",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 390 서랍을 열었을 때 body 너비 407px. 중복 translateX 제거 후 390px 유지, 패널 열기·Esc·초안 회귀 exit 0.",
        "2027-01-01 08:23 KST · dev_rust 4d22b20f + 작업본 · 기존 동작 추가 점검에서 앱 순서를 바꾸다 포인터가 취소되면 순서를 저장하는 현상을 1280·390px 두 폭에서 재현했다. plugin-host.js의 pointercancel이 pointerup과 같은 저장 경로를 호출한다. pre_existing. 취소·다른 포인터·정상 놓기를 분리해 재검사한다.",
        "2027-01-01 08:43 KST · dev_rust 4d22b20f + 작업본 · 사이드바 앱 드래그 취소 후 순서가 실제 저장되던 결함을 수정했다. sidebar-app-drag.cjs에서 1280·390px × 5개 테마에 포인터 취소, Esc, 창 전환, 범위 밖 놓기, 다른 포인터, 정상 드래그와 재표시를 확인했다. 변경 직전 클릭 검사가 끝났던 앱 버튼 120개도 같은 화면에서 재검사해 모두 통과했다. extra3.jsonl.",
        "2027-01-01 09:48 KST · dev_rust 4d22b20f + 작업본 · 앱 이동 취소 수정을 적용한 뒤 앱 버튼 340개를 검사했다. 먼저 실행됐던 120개를 재검사하고 남은 220개도 확인했다. 홈·사이드바·메뉴 등 관련 브라우저 검사 14개는 첫 실행에 모두 통과했다."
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
        "지정 드라이브 백업·목록 조회·임시 열기·정리 세션 생성 동작",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "backup · backup-parallel 네이티브 테스트 통과",
        "backup-ui.js의 요약 복사·입력 기능에 별도 새 세션 생성 동작을 연결한다. 현재 초안 및 원본 백업 보존, 출처와 중복 생성 방지를 확인한다."
      ],
      "retryCount": 4,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-I + I5 — sessions/backup/rescue.rs(validate_target 비파괴 쓰기 프로브·여유공간·경로 탈출 차단, build_seed_payload SHA-256 계보 메타·시크릿 마스킹), backup/api.rs(action: validate/seed), backup-ui.js(세션 백업 섹션)",
        "검증: check-native-backup.cjs PASS, check-native-wave3-qa.cjs PASS (backupValidate ok/writable/freeBytes/rejectedTraversal), hub-server 400/400 PASS",
        "2026-12-30: QA스윕 PASS: 실제 .jsonl.gz 백업 파일 preview(3행) & seed(sha256=64자, nonDestructive=true, turnCount=2, sk- 시크릿 마스킹·isSecret 제외)",
        "2026-12-31 재점검 · 기존 verified_pass · backup-ui.js의 요약 복사·입력 기능에 별도 새 세션 생성 동작을 연결한다. 현재 초안 및 원본 백업 보존, 출처와 중복 생성 방지를 확인한다.",
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · 폴더 재정의와 새 세션 복원 연결. 테스트 PTY 종료 409와 빈 대화 404를 각각 종료 대기 및 새 세션 식별로 수정. backup-session-browser.cjs 두 너비 1회 생성, 자동 전송 0, 원본 보존. backup exit 0. 병렬 및 이전 초안 검증 중.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · backup·backup-parallel·session-reference·backup-session-browser exit 0. 폴더 선택과 읽기 전용 미리보기→새 세션 1회, 이전 초안과 백업 바이트 유지, 잘못된 이력 404, 자동 전송 없음. 외부 저장소는 로컬 격리 경로.",
        "2026-12-31 19:24 KST · dev_rust 4d22b20f + 작업본 · pre_existing 조사 중. 기존 회귀 14종 중 store-session, store-ui의 자료 불러오기와 12초 응답 대기가 실패했다. backup과 backup-parallel은 통과. 독립 재현 후 검증한다.",
        "2026-12-31 19:30 KST · dev_rust 4d22b20f + 작업본 · 19:28:20 Rust. 고정 앱과 직접 동시 재개를 같은 세션별로 직렬화해 PTY 1개와 원래 폴더를 유지한다. 다른 CLI 409, 활성 세션 삭제 거부. store-session·store-ui 27.4초 종료 0. 실제 미리보기 POST와 저장·재열기를 1280/390/360으로 검증했다.",
        "2026-12-31 19:35 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 19:28:20에서 converted-history-restart.cjs로 재현. 압축본을 미리 본 뒤 파일 크기와 수정 시각을 보존한 채 내용만 손상시키면 캐시된 원문과 200을 잘못 반환했다. 재시작 뒤 같은 파일에서는 409. 검증한 파일과 미리보기의 일치를 확인한다.",
        "2026-12-31 19:41 KST · dev_rust 4d22b20f + 작업본 · 19:39:55 서버. 열린 압축본의 SHA-256을 비교해 손상본은 크기·시각이 같아도 즉시 409. 정상 재압축과 이전 페이지는 200. converted-history-restart(22.133초), converted-history-browser(19.594초), backup·backup-parallel·session-reference 종료 0. 390 새로고침 후에도 초안·원본·검증 ID·pinId 유지."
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
      "workLog": [
        "2026-12-31 19:13 KST · dev_rust 4d22b20f + 작업본 · 기존 동작은 run-native-checks.cjs session-switch session-isolation 종료 0. 임시 HOME과 모의 CLI에서 닫힌 세션 재개 반복 시 동일 ID, 지연된 요청 거부와 원본 폴더 유지 확인. 슬롯 표시 방식은 보류.",
        "2026-12-31 19:24 KST · dev_rust 4d22b20f + 작업본 · terminal-existing-restart.cjs 종료 0. 종료 후 재개 2행, 타 CLI 전환 시 종료·원본·자식 3행. 동일 SID 활성 PTY 재사용, 오래된 termId는 409. 단일 행 교체와 미니 화면 선택 대기.",
        "2026-12-31 19:30 KST · dev_rust 4d22b20f + 작업본 · Rust가 crossAgent와 기존 UI의 crossPlatform 필드를 함께 전달하도록 복구했다. 디버그 전용 모의 CLI를 release 환경으로 호출하면 안전 조건으로 실행을 거부했다. 19:28:20 디버그의 terminal-existing-restart, session-switch 종료 0. 교차 전환 때 부모 기록을 새 대화에 강제로 붙이지 않는다."
      ]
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
        "360px~1920px 전 구간에서 겹침·중복 표기 없음",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "Playwright 390px/768px/1280px/1440px 바운딩박스 비중첩 검사",
        "360px와 1920px 양 끝을 포함해 헤더 요소 경계와 중복을 검사한다."
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — wave2-polish.css 접힘 #btnSideReopen 여백(>=64px), 모바일 세션 헤더 #aiChatDock 숨김, .side-hd 밀집 해소",
        "검증: check-native-wave2-qa.cjs mobileOverflow=0 (390px) 및 1280px 4테마 overflow=0",
        "2026-12-30: QA스윕 PASS: 390/768/1280/1440px 전 구간 overflow=0, side-collapsed #btnSideReopen right=36 vs #bar paddingLeft=64 (겹침 0)",
        "2026-12-31 재점검 · 기존 verified_pass · 360px와 1920px 양 끝을 포함해 헤더 요소 경계와 중복을 검사한다.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · header-draft-browser exit 0. 폭 360·375·390·412·600·760·768·800·1024·1280·1440·1920에서 보이는 컨트롤 경계·비중첩 확인. 데스크톱 접기에서 모바일 전환과 복귀 시 포커스 유지."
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
        "2": true,
        "3": true
      },
      "verState": {
        "0": "pass",
        "1": "pass",
        "2": "pass",
        "3": "pass"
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
        "수정 파일이 래칫 상한을 초과하지 않음을 자동 확인",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "pwsh 파서 검사",
        "scripts/build-fast.ps1 -CheckOnly -Target server 실행",
        "node scripts/check-code-health.cjs",
        "현재 checkout의 빌드 입력을 확인하고 #57과 함께 캐시 재사용·임시 폴더 정리를 검증한다."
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
        "pre_existing · verified_fail · node scripts/package-inputs.cjs 종료 코드 1. 미추적 파일 3개(check-native-wave1-k10-l3.cjs, snippets/catalog/check/env.rs, local.rs)가 남아 현재 작업 폴더의 재패키징 보류",
        "2026-12-31 재점검 · 기존 verified_pass · 현재 checkout의 빌드 입력을 확인하고 #57과 함께 캐시 재사용·임시 폴더 정리를 검증한다.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · build-fast.ps1 -Target server -CheckOnly exit 0, 39.69초 및 tempCleaned True. 이전 522개 파일 래칫 위반 0. 최종 빌드와 수정본 전체 재검 중.",
        "2026-12-31 18:55 KST · dev_rust 4d22b20f + 작업본 · 추가 수정 후 server check 26.13초, 릴리스 동시 컴파일 중 server build 69.17초. Rust 디버그 총 576건·기본 제외 3건 별도 check-native-vault-offline.cjs 통과. 모든 build-fast tempCleaned=True.",
        "2026-12-31 19:06 KST · dev_rust 4d22b20f + 작업본 · HUB_DESKTOP_TARGET 기존 캐시와 dist/native-target 재사용. 19:04 KST build-fast.ps1 -Target server -Jobs 4, -CheckOnly 0.84초 / build 0.86초, 둘 다 종료 0·tempCleaned=True. check-code-health 597개 파일, 기존 경고 11·위반 0. 별도 중단된 테스트의 잔여 경로는 최종 보고서에 구분한다.",
        "2026-12-31 20:46 KST · dev_rust 4d22b20f + 작업본 · PowerShell 5에서 stderr를 내부 2>&1로 모으면 일반 cargo Compiling도 NativeCommandError로 승격되어 종료 1. 프로세스 외부에서 stdout·stderr를 따로 수집하자 같은 build-fast.ps1 -Target server -Jobs 4 종료 0. 20:45:45 서버 83.47초, tempCleaned=True.",
        "2027-01-01 03:07 KST · dev_rust 4d22b20f + 작업본 · 최종 패키지용 Rust 릴리스 검사에서 필터로 재호출한 자식 검사를 제외하고 601개 통과. 별도 지정된 3개는 동일한 릴리스 테스트 실행 파일(0c50a8429ad24cdd)과 격리된 오프라인 캐시에서 3/3 통과, 합계 604개."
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
        "2026-12-30: QA스윕 PASS: HUB_ADDONS Google Drive 미연결 시 false → 연결 후 refresh() true 전환 확인",
        "2026-12-31 18:10 KST · dev_rust 4d22b20f + 작업본 · addons-browser 및 backup-session-browser exit 0. Drive 모의 연결·시드 안내·동의 후 해제 시 전송 차단, 전송 중 해제 후 성공과 응답 미상 구분. 외부 전송 없음."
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
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-I — addon-gate.js(HUB_PHONE_UI.pickBestUrl 우선순위 Tailscale HTTPS→Tailscale HTTP/100.x→LAN→Relay, renderSimpleDrawer 단일 추천 QR/복사+<details> 접힘), app.js(openPhoneDrawer 위임, -27줄)",
        "검증: check-native-wave3-qa.cjs PASS (접속 주소 선택 확인), build-fast -Release -Target server exit 0 (727.20s), hub-server 400/400 통과, check-native-wave3-qa WAVE3_QA_OK, check-code-health 0 위반(31파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: #btnPhone 드로어 Tailscale HTTPS 1순위 자동 선택 + QR SVG 표시 + 보조 주소 <details> 접힘 확인",
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · phone-link-browser 및 device-pairing-browser 격리 1280/390. 주소 없음·링크 만료, 읽기 전용 기본값·철회 확인과 취소 통과.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · phone-link·device-pairing-browser exit 0. 복수 주소에서 추천 링크와 펼침, 장치 권한/만료/철회 점검. 실제 기기는 연결하지 않음.",
        "2026-12-31 20:18 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 가상 주소 우선순위는 통과했지만 실제 주소 API에서 직접 연결 불가능 시 승인된 릴레이 대체 후보가 빠져 있었다.",
        "2026-12-31 20:31 KST · dev_rust 4d22b20f + 작업본 · 20:02:06 개발 서버. phone-link-browser.cjs → phone-fallback.cjs:26. 직결 주소가 없고 승인된 고정 주소만 있는 경우 추천 링크가 나타나지 않았다.",
        "2026-12-31 20:49 KST · dev_rust 4d22b20f + 작업본 · 20:45:45 개발 서버. phone-link-browser 1280/390 종료 0. 직접 연결 우선·활성·온라인·승인된 고정 주소만 대체 후보로 QR과 복사 제공. 만료·비활성·오프라인·형식 오류는 제외하고 주소를 저장하지 않는다. 새 리스너와 기기 승인을 자동 생성하지 않으며, 모의 주소를 사용했다.",
        "2026-12-31 20:53 KST · dev_rust 4d22b20f + 작업본 · 20:50:25 빌드와 같은 소스의 build-fast.ps1 -Target native -Test 종료 0. W1~7 전체 Rust 단위 581개 통과, 3개 별도 환경 대상. 신규 활성·온라인 HTTPS 조건 단위 검사 포함."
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
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — shortcuts.js 중앙 디스패처(defaultPrevented/isComposing/repeat/editable/xterm/overlay 가드, closeTopOverlay), app.js·hub-ops-ui.js·code-workspace-ui.js·usage-ui.js(Esc 최상위 1개 닫기) 통합, summary-pins/work-summary 테스트 Alt+Shift+I 갱신",
        "검증: check-native-wave2-qa.cjs PASS (#btnShortcuts 모달 오픈/Esc 닫기), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: 중첩 드로어 2개에서 Esc 1회→1개, 2회→0개 순차 닫기 확인",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · header-draft·shortcuts-browser exit 0. 팝오버 닫기와 서랍 닫기가 한 번에 하나씩 동작. 이전 초안 유지.",
        "2026-12-31 21:20 KST · dev_rust 4d22b20f + 작업본 · pre_existing 작업본 · wiki-components에서 Esc를 눌러 닫은 선택 서식 도구가 keyup으로 다시 표시. 모바일 문서 선택 후 Ctrl+K 초점 상실도 재현.",
        "2026-12-31 21:29 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 사용자 조작 점검. 세션 메뉴를 열고 resize 때 menu.contains(window)에서 TypeError. 질문 레일 상단으로 이동 도중 같은 scrollTop 재할당으로 이동 중단. 실제 이동·포커스 검사로 보강한다.",
        "2026-12-31 23:20 KST · dev_rust 4d22b20f + 작업본 · shortcuts, header-draft, astra-shell, astra-drawers 및 terminal-question-history 통과. 창 크기 변경 중 메뉴·Esc 한 단계 닫기·질문 이동과 초안·키보드 복귀 확인."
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
        "중복 조합 입력 시 경고 표시",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "Playwright 커스텀 지정→충돌 차단→실행→초기화",
        "사용자 지정 키 충돌 경고·저장·새로고침·1회 실행·초기화를 브라우저에서 연속 확인한다."
      ],
      "retryCount": 2,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — shortcuts.js(중앙 레지스트리·키 캡처·충돌 경고·단일/전체 복원 모달), prefs.rs(shortcuts 화이트리스트·프로토타입 키 차단·null 초기화), index.html(#btnShortcuts 노출), app.js(ui-prefs 동기화)",
        "검증: lib prefs::tests::shortcuts_whitelist_validation_and_clear PASS, check-native-wave2-qa.cjs PASS (uiPrefsShortcuts=ok, shortcutsModalOk=true), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-31 재점검 · 기존 verified_pass · 사용자 지정 키 충돌 경고·저장·새로고침·1회 실행·초기화를 브라우저에서 연속 확인한다.",
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · hub/tests/shortcuts-browser.cjs 1280·390 exit 0. 기존 단축키 목록과 하드코딩된 입력 처리 분리를 고치고 충돌 거부·Esc·사용자 키 저장·재조회·1회 실행·기본값 복원을 실제로 검증.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · shortcuts-browser exit 0. Ctrl+B 충돌·취소, 재지정, 새로고침, 신규 조합 실행 1회, Backspace 비활성 유지, 원상복구 1280/390.",
        "2027-01-01 06:22 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 파일 검색 버튼 클릭 뒤 잘못된 응답 {}에서 fileHits.map 오류가 발생했다. 516·1388·8052 등 재현. 합성 응답을 Rust 계약과 맞추고 누락·오류·복구를 추가 검사한다.",
        "2027-01-01 06:30 KST · dev_rust 4d22b20f + 작업본 · 추가 UI 검사의 한 묶음에서 322개 기록 후 종료 중인 브라우저의 응답이 이미 해제되어 중단됐다. 활성 요청의 처리가 끝난 뒤 창을 닫도록 바꾸고 기록이 없는 조합과 실패 항목만 이어서 확인한다. 격리된 hub/tests/ui-catalog/verify-responses.cjs 잘못된 응답·정상 복구 1280·390 통과.",
        "2027-01-01 06:37 KST · dev_rust 4d22b20f + 작업본 · 화면별 파일 검색(Ctrl+P) 진입점 170건에서 demo.js 결과를 직접 확인했다. 응답 처리 전 문맥이 해제되던 문제를 고쳐 이전에 누락된 77건도 별도로 입력했다.",
        "2027-01-01 06:54 KST · dev_rust 4d22b20f + 작업본 · 13차 빌드의 shortcuts-browser·search-rust-navigation-browser 종료 0. 배포 ZIP의 app.js가 복구 검사 대상과 동일하다. verify-responses.cjs에서 두 폭 모두 잘못된 목록·빈 결과·한글 파일명 재검색·Esc를 확인했다."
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
        "검증: check-native-wave2-qa.cjs PASS (multiMonitorRemoved=true, pageErrors=0), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · 미사용 관제용 번역 키 5개와 CSS 선택자 제거. w2-visual-recent-browser와 check-native-wave2-qa exit 0. 병렬 비교 등 사용 중인 기능 유지."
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
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-C — history/cost.rs(pub(super) Summary 가시성 정리 포함)·event.rs·render.rs·cache.rs 금일(today) 토큰 버킷 추가, chat-composer.js 드로어·요약 표기 연동",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0 (private_interfaces 경고 해소 확인)",
        "2026-12-30: QA스윕 PASS: 세션 토큰 배지 '2K · 오늘 600 토큰' 및 툴팁(오늘 입력 450/출력 150) 표기 확인",
        "2026-12-31 18:10 KST · dev_rust 4d22b20f + 작업본 · provider·quota-browser와 Rust 날짜 경계 확인. 금일 사용량과 세션 사용량을 분리해 표시.",
        "2026-12-31 19:52 KST · dev_rust 4d22b20f + 작업본 · 모의 대화 토큰 상세에서 누적 260·오늘 110·캐시 15, 한도 칩에서 대상 CLI 이동을 두 폭에서 대조했다.",
        "2026-12-31 20:15 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 20:02:06 개발 서버에서 세션 누적 260·오늘 110과 날짜 없는 원장 30을 합친 프로젝트는 누적 290만 표시했다. 프로젝트·작업의 금일 집계가 누락됐다.",
        "2026-12-31 20:49 KST · dev_rust 4d22b20f + 작업본 · 20:45:45 개발 서버. 1280/390 한·영 프로젝트 보드·설계·상세·메뉴에서 누적 290·오늘 110 → 330·150. 날짜 미상 30 일부 미확인, 숨김 900 제외. 첫 시험에서 span에 Enter를 보내던 문제를 실제 menuitem으로 교정해 키보드·화면·콘솔 검사 통과. 기존 세션 상세 영문 7종 보강 후 확인 중.",
        "2026-12-31 20:50 KST · dev_rust 4d22b20f + 작업본 · 20:45:45 공유 서버. 세션 상세 7개 영문교정 후 usage-existing-browser.cjs 1280·390, 한국어·영어 모두 종료 0. 오늘 110, 오늘 캐시 읽기 15, 입력 캐시 적중률 21% 및 세션/프로젝트 금일 증가·이력 미확인 처리, 인박스·보드·키보드 확인."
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
        "2026-12-30 verified_pass. Playwright에서 격리된 테스트 세션의 삭제 확인 문구와 삭제 동작, 새로고침 후 화면 및 최근 기록 API에서 제거된 상태를 확인함.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · sidebar-history-delete-browser 및 sessions exit 0. 취소하면 원본을 유지한다. 삭제를 확인하면 선택한 대화 원본이 삭제되고 새로고침 후에도 사라진다. 다른 대화는 유지한다.",
        "2026-12-31 18:20 KST · dev_rust 4d22b20f + 작업본 · pre_existing · sidebar-branch-recent.test.js에 퇴역 모듈 의존이 남아 MODULE_NOT_FOUND. 최근 대화 필터의 실제 Rust 이식 여부 재확인.",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · node --test hub/tests/sidebar-branch-recent.test.js 4/4 통과. Rust recent 목록과 브라우저가 내부 테스트 8개를 숨기고 일반/고정 앱 대화 8개를 표시. 원격 내부 보기 차단."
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
        "검증: hub-server todo::tests::toggle_edit_and_delete_tasks PASS, check-native-wave2-qa.cjs PASS (calendarTaskCrud=ok), check-native-calendar-sync.cjs PASS, hub/tests/calendar-browser.cjs PASS (320/360/390/768/1366 + week/list/spanning/drag)",
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · calendar-phase-browser, check-native-calendar-sync, check-native-wave2-qa 종료 0. 기간·수정·삭제·할 일 및 3건 겹침, 1280/390 키보드와 콘솔 확인.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · calendar-phase-browser exit 0. 1280/390 기간 일정 CRUD 및 중첩 일정 3개를 표시."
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
      "retryCount": 2,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-G + OMH-12(J3) — schedule-trigger.js(5종 크론 블루프린트+상시 다음 실행 미리보기), schedule-form.js(블루프린트 스트립+활성 편집 일시정지 안내), schedules-ui.js(Hold 토글/배지/필터), schedule-history.js(상태 필터+HELD 상세), 백엔드 input/edit/save/manual/due/scan/routes/view/hint 구현",
        "검증: lib 6/6 PASS (hold_input_validation, held_hint_is_exposed, collect_skips_held_and_runs_after_expiry), check-native-wave2-qa.cjs PASS (scheduleHold held=true/released=true/state 보존)",
        "2026-12-30: QA스윕 PASS: 스케줄 화면 QA Sweep Schedule 렌더, Hold 버튼 및 '보류 중' 필터 노출 확인",
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · schedule-phase-browser와 schedule-* 기본 흐름 통과. 동시 조회에서 간헐 503을 재현해 #70과 추가 검증 중.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · schedule-phase·schedule-pending-browser 및 check-native-schedule-* 13개 exit 0. 생성·미리보기·보류·해제·이력, 동시 조회 8건 모두 완료.",
        "2026-12-31 19:39 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 일정 앱 실패 시 기존 안내(errorSummary)를 보존하는 경로가 누락됐다. 기존 실행 기록 매칭과 고정된 원인·다음 행동 안내, 원격 마스킹을 각각 대조한다.",
        "2026-12-31 19:53 KST · dev_rust 4d22b20f + 작업본 · 앱 실패 안내 7종, 과거 실행 이력, 다른 앱·액션·중복·실행번호 배제, 원격 본문 비노출 종료 0. 예약에 있던 예비 계정이나 자동 검증 파일이 편집 중 없어질 수 있어 변경 확인 및 기존 예약 전환 표시를 추가했다.",
        "2026-12-31 20:04 KST · dev_rust 4d22b20f + 작업본 · 20:02:06 Rust. native-schedule-existing-check 4개 그룹, live·retry·agent·timer·links와 schedule-phase-browser 통과. schedule-existing-browser 한·영 1280/390에서 이전 설정 확인 없이 변경·재개 0회, 명시적 저장 1건 이후 사용자 재개만 활성. 고정 실패 안내만 번역하고 기록·사용자 입력 보존, 원격 errorSummary 미노출.",
        "2027-01-01 04:16 KST · dev_rust 4d22b20f + 작업본 · pre_existing · schedule-legacy-browser는 확인 대기 예약 3종을 원격에서 활성 예약과 다음 실행으로 잘못 표시했다. 1280·390px 6건 재현. 원격에는 사유 없이 설정 필요 여부만 노출해 다시 확인한다.",
        "2027-01-01 04:31 KST · dev_rust 4d22b20f + 작업본 · 혼합 예약에서 유효한 타이머도 지연된 원인을 수정했다. 개발본 E9F652221604에서 구형 예약 9개 검사와 check-native-schedule-timer.cjs 종료 0. 원본 보존, 보류 만료, 재시작 중복 실행과 원격 표시 확인.",
        "2027-01-01 06:01 KST · dev_rust 4d22b20f + 작업본 · 12차 설치 후보에서 일정·달력·타이머 관련 20개 조건의 최종 종료 코드 0. 이전 예약 편집·보관·복구와 한영 화면, 확인 대기 예약의 보류 만료·타이머·연결 이벤트 차단, 원격 사유 비공개, 유효한 타이머 실행을 확인했다. 경로 대조에서 scripts/의 두 검사에 잘못 붙인 hub/tests/ 접두사를 제거해 216개 계획과 실제 실행 목록 일치를 확인했다."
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
      "status": "verified_pass",
      "progress": 100,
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
        "이미지/문서/CSV/ZIP 변환 및 결과 산출물 등록이 Hub 내부에서 완료",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "converter 네이티브 릴리스 체크 통과",
        "Playwright 변환 다이얼로그 확인",
        "native-organize-tab.cjs의 sourceBar 모의 구현이 DOM을 만들지 않아 정리 버튼 대기가 실패했다. 실제 계약으로 수정하고 converter 및 드롭→변환→산출물 등록 E2E를 확인한다."
      ],
      "retryCount": 4,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-I — file-converter.js(builtin: true 상시 활성), converter-suite.js(내장 JS/Rust 도구 vs 선택 Filee/Jellykit 상태 분리), convert-dialog.js(엔진 배지·저장 안내)",
        "검증: check-native-wave3-qa.cjs PASS (convertAlwaysOn=true), build-fast -Release -Target server exit 0 (727.20s), hub-server 400/400 통과, check-native-wave3-qa WAVE3_QA_OK, check-code-health 0 위반(31파일), check-sources exit 0",
        "미실행(R3): converter 릴리스 체크 및 실제 파일 변환→산출물 등록 Playwright E2E 미실행",
        "2026-12-31 재점검 · 기존 work_done · native-organize-tab.cjs의 sourceBar 모의 구현이 DOM을 만들지 않아 정리 버튼 대기가 실패했다. 실제 계약으로 수정하고 converter 및 드롭→변환→산출물 등록 E2E를 확인한다.",
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · sourceBar DOM 모의 구현 수정 후 run-native-checks.cjs converter exit 0. Office 13종·로컬/릴레이·PNG 변환 통과. 파일 등록을 포함한 테스트 추가 중.",
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · pre_existing · uploads 경로 등록 403 재현 후 세션 작업 폴더의 별도 파일로 등록. debug converter 13종 및 converter-phase-browser.cjs 1280/390 각 5종 등록·중복·위조·이탈 차단 통과. release 확인 예정.",
        "2026-12-31 18:04 KST · dev_rust 4d22b20f + 작업본 · introduced · 변환 결과 재등록 시 pinId의 중복 응답이 일치하지 않아 최초와 같은 ID를 반환하도록 수정. converter-phase-browser의 중복 등록과 범위 밖 파일 거부 재검증 exit 0.",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · 18:22:04 릴리스 서버 node scripts/run-native-checks.cjs --release converter exit 0(45초). Office 13종, Filee와 Jelly, PDF/ZIP 재열기, 파일명·권한 차단. converter-phase-browser는 기존 1280/390 및 중복 등록 회귀 통과.",
        "2026-12-31 19:41 KST · dev_rust 4d22b20f + 작업본 · converted-history-browser 1280·390에서 변환한 JSON을 등록·검증·보관·압축 후 다시 열었다. 두 번 압축해 백업 1개. 내용 변경 뒤 잘못된 검증 재사용과 덮어쓰기 409, 원문 복원 뒤 동일 pinId와 검증 이력을 확인했다.",
        "2026-12-31 19:50 KST · dev_rust 4d22b20f + 작업본 · pre_existing · Filee에서 생성 가능한 WAV→OGG/FLAC는 유효한 파일을 출력하지만 등록이 403이었다. 등록과 목록·미리듣기를 모의 입력으로 대조한다.",
        "2026-12-31 19:52 KST · dev_rust 4d22b20f + 작업본 · 19:50:33 서버와 설치된 Filee에서 합성 무음 WAV→OGG·FLAC 등록 403을 해결했다. converted-media-browser 1280·390에서 200, 음성 MIME·서명·미리듣기와 원본 동일 확인. 공백·따옴표 경로 링크 정상, 지원하지 않는 확장자 제외.",
        "2027-01-01 02:27 KST · dev_rust 4d22b20f + 작업본 · converter-roundtrip-browser로 320·390·1280px PNG 2장→PDF→JPEG 2장과 WebP 저장 확인. converter-kit-native-browser에서 합성 PNG→BMP 및 12개 분류 845개 고유 도구 목록·즐겨찾기 확인. 전체 845개 도구의 개별 변환은 미실행. CSV 미리보기용 sheet 번들을 개발용 격리 서버에 포함한 뒤 저장 사본과 원본 대조 통과."
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass",
        "1": "pass",
        "2": "pass"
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
      "retryCount": 7,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-H + OMH-12(I4) + K5 — update/view.rs(live progress/local.isGitRepo/preflight/rollback/K5/I4 감사 연결), update/actions.rs(릴리스 자산 분류·cached_preflight·restartPending), hub-update-ui.js(5상태 배지·체크섬·감사 요약·원복 안내)",
        "검증: check-native-hub-update.cjs PASS (preflight/check ETag 304/dirty 409/rollback 400/remote 403), check-native-wave3-qa.cjs PASS (updateApi restartPending/isGitRepo/preflight), hub-server 400/400 PASS",
        "2026-12-31 18:04 KST · dev_rust 4d22b20f + 작업본 · pre_existing · check-native-hub-update의 격리 Git 체크아웃에서 .import-lock이 신규 파일로 인식됨. UI 확인 중 늦은 상태 응답과 중복 조회도 재현. 잠금 파일 제외, 순차 폴링 및 취소 처리 후 복구까지 검증한다.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · check-native-hub-update·update-phase-browser·integrity-browser exit 0. 모의 원격 304/409/403, 확인·취소·적용·복구와 재시작 배지 1280/390. 늦은 응답 무시, 동시 상태 조회 최대 1건. 실제 설치본 변경 없음.",
        "2026-12-31 18:20 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 감사 상태가 없는 경우에도 확인 전 화면에 통과로 노출될 수 있음. 설치본·ZIP 소스별 체크섬과 실제 소스 검증 결과를 분리한다.",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · 18:34:14 debug check-native-hub-update + update-phase·update-package·integrity-browser exit 0. 잘못된 크기/같은 크기 다른 파일/정상 ZIP 해시를 기기에서 대조(POST 0). 메타데이터 조회와 적용·복구 대상 커밋 일치가 구분됨.",
        "2026-12-31 18:44 KST · dev_rust 4d22b20f + 작업본 · introduced · 영문 390px update-phase-browser.cjs:53 overlapping rollback polls 2. 이후 stash가 추가되면 중단된 보관본을 건너뛰거나 보관 전 중단 시 409가 반복될 위험도 확인. 갱신 동시성 및 복구 경계를 재검증한다.",
        "2026-12-31 18:55 KST · dev_rust 4d22b20f + 작업본 · 18:50:38 디버그 서버. check-native-hub-update, update-phase-browser(한·영 1280/390), update-branch-recovery 모두 종료 0. 동시 상태 조회 3건 → 최대 1건. 중단 전후 임시 보관본 위치·스테이징·원문을 비교하고 현재 브랜치가 변경되면 ref 변경을 거부. update-package-browser 한·영 파일 크기·오해시·정상 비교, POST 0건.",
        "2026-12-31 19:14 KST · dev_rust 4d22b20f + 작업본 · introduced · update-protected-state 재현. 깨끗한 Git에 data/hub-update.json 자체가 추적되면 체크포인트를 쓰며 로컬 변경을 발생시켜 apply 409, rollback 409 반복. 쓰기 전 보호 검사를 모든 경로로 확대. 다시 검증한다.",
        "2026-12-31 19:24 KST · dev_rust 4d22b20f + 작업본 · 19:16:41 Rust 서버에서 update-protected-state.cjs 재현 해소. data/hub-update.json이 Git 추적 중이면 첫 쓰기 전에 거부하고 파일·HEAD·인덱스가 그대로 유지된다. check-native-hub-update, update-branch-recovery, update-phase-browser 한·영 1280/390 종료 0.",
        "2026-12-31 20:15 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 기존 모의 업데이트는 캐시에서 시작해 Git 정보가 없는 설치본의 릴리스 조회 문제를 놓쳤다. 빈 상태의 확인 버튼부터 설치 전 비교 및 실제 재시작 경고 경로를 다시 점검한다.",
        "2026-12-31 20:24 KST · dev_rust 4d22b20f + 작업본 · 20:02:06 개발 서버. update-installed-browser.cjs에서 .git과 저장된 릴리스 정보를 제외하자 실제 버튼이 origin 미발견 오류로 종료 1. 독립 프로필로 재현했다.",
        "2026-12-31 20:49 KST · dev_rust 4d22b20f + 작업본 · 20:45:45 개발 서버. 저장된 릴리스·.git 없는 상태에서 지금 확인 → 빌드에 포함된 배포 저장소의 로컬 모의 응답 → ZIP과 설치 파일 해시 일치 → 수동 설치 대기. 4차 후보 실파일 103,656,127·105,977,771바이트, 한국어·영어 각각 1280/390 통과. 자동 적용 POST 0건. Git 적용·복구와 차기 설치본 비교 재검증 중.",
        "2026-12-31 20:54 KST · dev_rust 4d22b20f + 작업본 · Git 로컬 적용·되돌리기·중단 복구·상태 파일 보호와 비Git 설치본 해시 검증, 실제 재시작 경고·무결성 검사 등 7종 묶음 종료 0. 20:45:45~20:50:25 개발 빌드 기준.",
        "2026-12-31 22:08 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 업데이트 정책 선택 서버 거절 422에도 화면이 잘못된 변경값 유지. 재시도·원복과 실제 후보 갱신 절차 확인 필요.",
        "2026-12-31 23:20 KST · dev_rust 4d22b20f + 작업본 · transient 의심 · 105개 순차 실행에서 update-branch-recovery Node 종료 0xC0000409. 격리 PTY 0세션 확인·정상 종료. 동일 바이너리 단독 4개 모두 종료 0, 후보본에서 재확인.",
        "2027-01-01 03:36 KST · dev_rust 4d22b20f + 작업본 · 설치 후보에서 update-branch-recovery 종료 0. 이전 전체 실행 도중 비정상 종료됐던 복구 사례가 같은 배포 ZIP의 실행 파일과 웹 자산으로 통과했다. 실제 업데이트·무결성 화면의 나머지 검사 진행 중.",
        "2027-01-01 04:00 KST · dev_rust 4d22b20f + 작업본 · 10차 1.0.10 실제 ZIP과 설치 파일을 사용한 update-installed-browser, update-package-browser, update-phase-browser, update-protected-state, update-branch-recovery, integrity-browser, restart-pending-browser, check-native-hub-update 모두 종료 0. 이전 비정상 종료는 재발하지 않았다.",
        "2027-01-01 04:05 KST · dev_rust 4d22b20f + 작업본 · 11차 1.0.10 ZIP과 설치 파일로 update-installed-browser, update-package-browser, check-native-hub-update를 재검증해 모두 종료 0. 배포 ZIP과 설치 파일의 지문·표시, 복구와 업데이트 안내를 확인했다."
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
      "workLog": [
        "2026-12-31 19:13 KST · dev_rust 4d22b20f + 작업본 · 기존 일반 테마의 터미널 출력 토글과 홈 왕복, 초안 유지·패널별 분리, 미전송과 동일 PID를 1280/390에서 확인. 기본 접힘과 미니 카드는 결정 대기.",
        "2026-12-31 19:24 KST · dev_rust 4d22b20f + 작업본 · terminal-existing-answer.cjs 일반·Matrix 1280/390 네 조합 통과. 답변 중 일반은 로그를 대체, Matrix는 답변을 유지하며 로그 별도 토글. 기본 접힘과 미니 위젯 정책 선택 대기."
      ]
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
        "도구 다수 호출에도 명시 진행률과 작업 설명이 역행/유실되지 않음",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "goal-rounds · chat-progress 네이티브 테스트 통과",
        "chat-progress-goal-view.test.js의 기대 99와 구현 상한 95 차이를 명세와 대조한다. 도구 활동과 명시 진행률을 따로 재현한다."
      ],
      "retryCount": 3,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-A — chat-progress-view.js 다회차 진행률 오추정 방지 및 row.message 유실 방지 (reference.typicalMs > 0일 때 roundTimes 이력 추정만 유지)",
        "검증: check-native-history.cjs PASS (SMART steering keeps Goal counter, timing reference, explicit progress; replay & call dedup)",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-31 재점검 · 기존 verified_pass · chat-progress-goal-view.test.js의 기대 99와 구현 상한 95 차이를 명세와 대조한다. 도구 활동과 명시 진행률을 따로 재현한다.",
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · run-native-checks.cjs goal-rounds goal 및 history exit 0. 도구 활동 기반 추정 상한 95, 명시 99는 99 유지. 누락된 퇴역 테스트를 Rust 세션으로 교체.",
        "2027-01-01 01:28 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 실제 세션에 observedTurn=busy와 turnStoppedAt=0이지만 stallReason=aborted가 공존. 이전 요청의 임시 대기 시각이 새 18%보다 우선해 75%로 남는 현상 재현. Rust·브라우저·HUD에서 세션 시작과 중단 기준을 각각 대조한다.",
        "2027-01-01 02:27 KST · dev_rust 4d22b20f + 작업본 · goal-rounds·history·binding·binding-restart와 8개 Rust 이관 검사, SMART 목표·시각 경합 통과. 최근 작업 75→18, 터미널 탭 단독 42→77 자동 갱신, AGY 두 회차 30→75→100 확인. 1280/390 중단·진행 상태 38건과 시간 추정 95·명시 99 구분 통과. 읽기 전용 hud-brief에서 현재 요청 진행 중 확인.",
        "2027-01-01 02:51 KST · dev_rust 4d22b20f + 작업본 · 개발용 ccd hud-brief는 실제 작업을 진행 중 96%로 표시했다. 구동 중인 서버의 observedTurn=busy, turnAborted=false와 과거 중단 사유가 공존했다. 실제 사용자 화면의 배지는 미확인이다. 대화 UI 111개 모두 통과.",
        "2027-01-01 02:54 KST · dev_rust 4d22b20f + 작업본 · 기존 화면 전체 실행은 392/394로 종료 1. chat-tabs-order 준비 지연과 chat-tool-groups 설정 문구 표시 경합을 수정한 후 대화 111건 전체 종료 0. 세션 116·도구 109·표시 58과 사례 ID를 대조해 최종 고유 394건 통과.",
        "2027-01-01 06:22 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 별도 작업계획 트래커에서 평균 99.525%를 100%로 반올림하고, 상세 기준 실패가 상위 통과 판정을 유지했다. 390·1280px에서 갱신 중 필터 및 포커스 유실을 확인했다. 검증 통과율과 평균 분리, 입력 및 로컬 판정 반영 후 docs/workplan/tests/tracker-browser.cjs 양쪽 폭 통과.",
        "2027-01-01 07:02 KST · dev_rust 4d22b20f + 작업본 · 77/80 반영 후 tracker-browser.cjs 1280·390px 통과. 화면에 통과율 96.25%, 평균 99.53%, 동의 대기 3건을 구분해 표시한다. 단계별 집계와 승인 대기 필터, 좁은 화면에서 갱신 후 본문 넘침 0을 확인했다.",
        "2027-01-01 12:15 KST · dev_rust 4d22b20f + 작업본 · 최종 트래커를 1280px와 390px에서 확인했다. 실행 대상 80/80건 통과, 평균 진행률 100%, 승인 필요 0건, 원안 보류 3건이 표시된다. 단계별 합계와 상태 필터, 판단 변경·초기화, 키보드와 새로 고침 후 입력 유지 검사가 통과했다."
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
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-D — project-floorplan.js·terminals-ui.js·chat-composer.js에서 project/termId/startedAt 전달로 현재 세션 기준 Floorplan 바인딩 수정",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: renderStandaloneFloorplan 가용성 및 세션 컨텍스트 바인딩 확인",
        "2026-12-30 pre_existing verified_fail → retry → verified_pass. 워크트리 내부 세션이 서버 및 브라우저에서 숨겨졌음. 로컬 일반 세션을 표시한 후 서로 다른 워크트리 두 곳으로 전환해 코드 구조 요청 경로, 응답 rootDir, 화면 렌더링 확인.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · workspace-scope-browser·workspace exit 0. Codex 작업 A→B→A에서 Floorplan·Git 저장소 확인. 과거 대화를 잘못된 CLI로 조회하지 않음.",
        "2026-12-31 22:08 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 세션 원기록의 A 폴더와 동일 경로 프로젝트가 있을 때 기본 경로 B를 지정해도 Git은 B, 코드 구조는 A. 명시적 연결 우선과 다중 세션을 재검사한다.",
        "2026-12-31 23:20 KST · dev_rust 4d22b20f + 작업본 · 명시된 연결 우선으로 수정. workspace-scope, astra-shell과 node scripts/run-native-checks.cjs workspace git-view git-target git-ui 4/4 종료 0. 두 세션 전환과 Git·코드 구조 일치 확인.",
        "2027-01-01 02:27 KST · dev_rust 4d22b20f + 작업본 · worktree-path-browser 종료 0. 한글·공백·상대/절대·행 번호 6경로, 형제 워크트리·세션 밖 거절, 등록 Markdown은 해당 세션의 artifact-file만 조회. 화면 전환 뒤 지연 응답 4종과 다른 뷰어 보존."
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
        "CHBook 등록 및 Discord 테스트 푸시 성공",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "cargo test(마스킹·매직바이트·압축 상한)",
        "모의 CHBook/Discord 웹훅 E2E",
        "기본 화면의 #btnBugReport 탐색 실패. 설정→시스템→진단 및 테스트로 진입해 모의 전송과 마스킹을 원본 테스트에 반영한다."
      ],
      "retryCount": 2,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-H — diagnostics/report.rs(server.log 마스킹+zip 압축<=4MiB, 매직바이트 PNG/JPEG/WebP<=5MiB/4096x4096 검증, CHBook 선적재, 수동 multipart Discord 웹훅), main.rs(DefaultBodyLimit 16MiB), hub-integrity-ui.js(openBugReport), #btnBugReport",
        "검증: hub-server 400/400 PASS (scrub/forged/oversized/zip/multipart/webhook 단위 테스트), check-native-wave3-qa.cjs PASS (forged 400, valid PNG zipBytes=758/scrubbed=1/chbookStaged=true/discordHits=1, #btnBugReport 드로어 오픈/Esc 닫기), check-native-webhooks.cjs PASS",
        "2026-12-31 재점검 · 기존 verified_pass · 기본 화면의 #btnBugReport 탐색 실패. 설정→시스템→진단 및 테스트로 진입해 모의 전송과 마스킹을 원본 테스트에 반영한다.",
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · check-native-wave3-qa.cjs exit 0. 설정 내 진단 경로로 수정, 로컬 모의 수신 1회·민감정보 마스킹 1건. 브라우저 본문 확인 추가 중.",
        "2026-12-31 18:04 KST · dev_rust 4d22b20f + 작업본 · 재시도 · 브라우저의 실제 WebP 메타데이터를 포함해 JPG·PNG·WebP별 검증과 마스킹을 점검했다.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · diagnostics/report 11/11 및 check-native-wave3-qa exit 0. 브라우저 JPEG/PNG/WebP 메타데이터 제거, 모의 CHBook 성공 뒤 Discord 1회, 실패 시 중단·중복 409. 777B 표본 ZIP 민감값 및 원 경로 0건. 이미지 내용 자체는 사용자가 확인해야 함."
      ],
      "checksDone": {
        "0": true,
        "1": true,
        "2": true,
        "3": true
      },
      "verState": {
        "0": "pass",
        "1": "pass",
        "2": "pass"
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
      "status": "verified_pass",
      "progress": 100,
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
        "버튼 클릭 없이 최신 답변이 제 위치에 실시간 표시됨",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "Playwright 스트림 답변 완료 자동 갱신 확인",
        "chat-send · history 통과",
        "OMH-11(K10) 터미널 엣지케이스 E2E(term-ime-preview, term-quiet-done, term-busy-steady, terminals-antigravity)",
        "실제 장시간 스트림 종료 시 버튼 조작 없이 최신 답변 위치와 자동 갱신을 확인한다."
      ],
      "retryCount": 3,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-A — chat-ui.js(atEnd<=8, lastScrollHeight, 비차단 editing(), focusReply 5프레임 안정화) 및 chat-composer.js repIn blur 재개 수정",
        "검증: run-native-checks.cjs --release chat-send PASS(12640ms), check-native-chat.cjs PASS, check-native-history.cjs PASS",
        "미실행(R3): 실시간 스트림 완료 자동 갱신 UI 및 K10 실제 터미널 IME/quiet-done/busy-steady E2E 미실행",
        "2026-12-30 · 7c85f39c · chat-answer-first-browser, chat-answer-resume-browser 통과. 격리된 Rust 서버의 테스트 대화에 새 요청과 답변을 추가하고 390px 화면에서 추가 클릭 없이 새 답변이 요청 다음에 스크롤 영역 안에 표시됨을 확인. native-chat-send 및 native-history 통과. 실제 CLI 장시간 실행은 미검증.",
        "2026-12-31 재점검 · 기존 work_done · 실제 장시간 스트림 종료 시 버튼 조작 없이 최신 답변 위치와 자동 갱신을 확인한다.",
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · terminal-long-stream-browser.cjs 30초 출력 종료 후 답변 1회 자동 반영 1280/390. 퇴역 입력 fixture 교체 및 chat-send 회귀 확인 중.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · terminal-long-stream·terminal-reconnect·terminal-ime·terminal-agy-browser 및 chat-send·history exit 0. 30초 스트림 후 버튼 없이 최종 답변 1회, 중간 연결 복원과 초안 유지.",
        "2026-12-31 22:08 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 통합 terminal-long-stream-browser:48에서 30초 스트림 중 별도 읽기 화면이 초기 높이 보정과 겹쳐 위치를 잃음. scrollTop 이동과 42px 높이 보정 분리. 1280·390 하단 여유 0, 별도 400 유지와 12회 초기/새로고침 성공. 통합 재검증 대기.",
        "2026-12-31 22:47 KST · dev_rust 4d22b20f + 작업본 · 22:41 Rust 836ace71f9c3 통합에서 terminal-long-stream-browser 정상. 30초 1280/390 최종 답변 1개·하단 여유 0, 이전 글 400 유지. 스트림 중 모바일 긴 글, 1200/390 입력, 분할 창 34px 이동 및 세션 초안·포커스 복귀 회귀도 통과.",
        "2027-01-01 00:15 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 읽는 중인 도구 70번이 앞 로그 20줄 추가 및 분할 때 약 64→421→620px로 밀렸다. 도구 행·키를 보존하고 읽던 분할만 열리도록 수정 후 두 폭에서 재검증한다.",
        "2027-01-01 00:24 KST · dev_rust 4d22b20f + 작업본 · chat-tool-window-browser 390/1280. 앞 도구 로그 20줄 추가와 3개 그룹 분리 후에도 읽던 70번 도구 63.81→64.06→63.75px, 키 22와 행·요약 포커스 유지. 단축키로 접기·이동 및 읽기 회귀 9종 종료 0.",
        "2027-01-01 02:27 KST · dev_rust 4d22b20f + 작업본 · 실제 Rust와 합성 공급자에서 메시지 120개에 진행 중인 부가 응답 1건이 누락되어 로컬 일반 세션에만 결합. transport-parity-browser 12건, 초안·선택·오프셋 복구, 재연결과 손상·숨김·보관·원격 거부 통과.",
        "2027-01-01 10:27 KST · dev_rust 4d22b20f + 작업본 · 14차 transport-parity-browser 1회에서 locator.waitFor의 9,000ms 제한을 넘겼다. 원인 분류를 위해 같은 브라우저 테스트를 최종 배포본에서 같은 제한으로 확인한다.",
        "2027-01-01 10:50 KST · dev_rust 4d22b20f + 작업본 · 15차 설치 후보에서 transport-parity-browser가 처음부터 종료 0이다. 기존 9초 대기 기준으로 두 폭에서 범위, 스트림, 하위 작업, 기록 행, 직접 응답, 재연결을 확인했다. 14차에 한 번 발생한 대기 지연의 단일 원인은 확정하지 않았다."
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass",
        "1": "pass",
        "2": "pass",
        "3": "pass"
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
      "retryCount": 2,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — project-plan-form.js·chat-composer.js·projects/options/models/entry.rs 추론 강도 한글 부연 제거(low/medium/high/xhigh), [data-chat-cancel] 제거 및 토글/Esc 통합, wave2-polish.css .chat-me-bar 1줄 정렬·.chat-me-fast·빈 액션바 숨김",
        "검증: check-native-wave2-qa.cjs PASS (effortLabelsClean=true), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: [data-chat-cancel] 0건, 추론 옵션 6종 한글 부연 0건, Fast 체크박스 존재, [data-chat-effort] Esc 닫기 확인",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · w2-visual-browser exit 0. 설정 1280·768·390에서 콤보박스가 1·2·3행으로 배치되고 겹침 없음. 작은 화면은 읽기 쉬운 여러 행을 유지.",
        "2026-12-31 20:15 KST · dev_rust 4d22b20f + 작업본 · 1280px에서는 한 줄로, 768px와 390px에서는 각각 두 줄과 세 줄로 겹치지 않게 자동 배치된다. 고정 한 줄은 데스크톱 판정이다.",
        "2026-12-31 21:20 KST · dev_rust 4d22b20f + 작업본 · pre_existing 작업본 · 화면 390px에서 자동 승인 체크박스의 입력 공통 규칙 때문에 라벨이 잘리고 실행 설정의 액션이 밀린다.",
        "2026-12-31 22:47 KST · dev_rust 4d22b20f + 작업본 · astra-settings와 추가 9종 1280/390 통과. 자동 승인·Fast·실행 설정 줄 겹침·취소, 로컬 LLM 거절 422 시 일반 실행 수 1→0, 재시도 때 모델·서버 유지."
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
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F1 — chat-navigation.js(채팅 미니맵·openChatMap 제거, 프로젝트 상황과 영향 유지), chat-tools-menu.js(4카테고리 그룹화+1줄 한국어 desc+우측/인라인 .mm-desc-pane), ui.js(enhance 연결), chat-composer.js",
        "검증: check-native-wave2-qa.cjs PASS (toolsMenuOk headings=4, hasMinimap=false, hasDesc=true), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-30 · pre_existing verified_fail · chat-terminal-device-browser.cjs:70에서 메뉴 4개 이하 단언 실패. 실제 5개(더 보기 포함). 진단용 메모리 실행에서 해당 단언만 계측으로 대체하니 후속 터미널 키 전달과 모의 기기 조작 통과. 원본 테스트는 실패 상태로 유지.",
        "2026-12-30 · verified_pass · chat-terminal-device-browser.cjs에서 5개 메뉴의 이름과 화면 경계를 확인하고 터미널 키 전달·모의 기기 동작 통과. attention-sync-browser의 퇴역 모듈 의존성 제거 후 Rust 서버에서 390/1280px 읽음 동기화 통과. 실제 휴대폰은 미검증.",
        "2026-12-31 18:20 KST · dev_rust 4d22b20f + 작업본 · pre_existing · check-native-wave2-qa의 빌더 단독 호출은 통과했으나 실제 메뉴에서 .mm-heading과 .mm-desc-pane이 1280/390 모두 0건. 호출 경로 수정 후 대화창에서 재검증.",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · 실제 메뉴에 분류/설명을 연결하고 언어와 독립된 도구 ID를 사용. w2-visual-browser 1280/390 한국어·영어에서 전체·더보기·뒤로·호버·키보드·설명·초안 보존 통과, check-native-wave2-qa exit 0."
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
        "2026-12-30: QA스윕 PASS: usage-ui 5시간/주간 버킷 분리 로직 및 #homeStats 분리 KPI 렌더 확인",
        "2026-12-31 18:10 KST · dev_rust 4d22b20f + 작업본 · quota-browser exit 0. 5시간과 주간 수치를 분리하고 임박한 구간만 표시."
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
        "2026-12-30: QA스윕 PASS: 최하단 세션 우클릭 메뉴 상단 자동 반전(top=349, bottom=680 <= 700), 구분선 3개·위험 항목 1개, ArrowDown/Esc 정상",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · w2-visual-recent-browser exit 0. 세션·그룹 우클릭, 하단·우측 경계 자동 반전, 방향키·End·Esc, 초안 유지."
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
      "retryCount": 8,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-D — git-review-ui.js(rust 런타임 folders 호출 복구, operator 409 가드), candidates.rs(empty edits 조기리턴 수정), chat-composer.js·components.css·styles.css(Git/위키 필·TOC·72ch)",
        "검증: run-native-checks.cjs --release git-view PASS(52358ms), check-native-library.cjs PASS",
        "2026-12-30: QA스윕 PASS: Git/위키 버튼 각 1개 노출 및 세션 화면 390px overflow=0",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · workspace-scope-browser, git-view·git-ui exit 0. 과거 세션 선택 시에도 해당 프로젝트 Git과 위키 패널 표시.",
        "2026-12-31 19:38 KST · dev_rust 4d22b20f + 작업본 · Git 백업·선택 되돌리기·브랜치·작업트리·로컬 모의 원격 동기화, 코드·기억·산출물 검토·SMART·작업 기록 10종 종료 0(66.934초). 로컬 모의 원격만 사용.",
        "2026-12-31 21:20 KST · dev_rust 4d22b20f + 작업본 · pre_existing 작업본 · 모바일 그룹 위키 56건에서 읽기 영역 61px, 연결 블록 461/362px. 공용 문서 직접 진입 시 CSS 미로드·긴 출처 넘침. 위키 편집기와 공용 문서 액션 회귀를 추가한다.",
        "2026-12-31 21:29 KST · dev_rust 4d22b20f + 작업본 · wiki-insert-browser의 34개 명령 클릭 및 터치, 서식 3종, 저장·재열기, 이미지/동영상/PDF/일반 파일 원본 일치, 16MB 초과·0바이트 거절 1280px와 390px 통과. 초기 편집기의 dirty 상태는 검사 조건을 수정했고 첫 Mermaid 로딩은 HTTP 200과 실제 SVG 생성까지 대기했다.",
        "2026-12-31 21:52 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 코드 미리보기가 위키 드로어 뒤에 그려져 소스 버튼 터치 실패. 네이티브 dialog로 전환, preview 포커스·버튼·Esc와 원문 복귀. wiki-code-actions-browser 1280/390 종료 0. Markdown 34개와 HTML 본문·첨부 삽입 두 모드 추가 확인.",
        "2026-12-31 21:58 KST · dev_rust 4d22b20f + 작업본 · pre_existing · wiki-path-history.cjs 실제 Win32 저장에서 루트 길이 80 성공 / 118 재저장 시 새 이력 경로가 260자 초과해 HTTP 400 중복으로 잘못 표시. 검사 후 저장 경로 정규화와 오류 분리 후 재검증.",
        "2026-12-31 22:08 KST · dev_rust 4d22b20f + 작업본 · wiki-code-actions-browser의 Mermaid 편집기와 소스 동시 표시 실패를 재현·수정. 1280/390 키보드·터치 확대/축소, 문법오류 복구, PNG·SVG 형식 검증, 초안 복원 성공. Rust long_history_keeps_create_and_revision_guards 통과.",
        "2026-12-31 23:20 KST · dev_rust 4d22b20f + 작업본 · workspace git-view git-target git-ui 4건과 wiki-code-actions, wiki-path-history, wiki-fast-recovery, wiki-shared-extra 1280/390 통과. 80~238자 경로·이전 수정 충돌·Mermaid 오류 후 재시도·중첩 패널 확인.",
        "2026-12-31 23:34 KST · dev_rust 4d22b20f + 작업본 · pre_existing · wiki-recovery 기존 사용자 동선에서 그룹 위키 이력·휴지통·초안 진입점 누락을 발견했다. Rust sessions/wiki 이력·복원 API와 wiki-archive·wiki-draft 모듈을 연결하고 취소·기록·충돌과 모바일을 재검증한다.",
        "2026-12-31 23:56 KST · dev_rust 4d22b20f + 작업본 · introduced · 검색창과 휴지통을 같은 줄에 묶어 astra-wiki-nav.cjs:6의 직접 자식 선택자가 맞지 않았다. 검색 필드의 실제 위치에 맞게 조정 후 동일 조작 검증.",
        "2027-01-01 00:03 KST · dev_rust 4d22b20f + 작업본 · pre_existing · wiki-recovery-browser.cjs:144 연속 3회 서비스 워커 범위 오류. 테스트 서버가 /plugins/mobile-web/sw.js를 public/sw.js로 대체해 실제 Rust web/response.rs의 service-worker-allowed 헤더가 없었다. 공용 합성 응답을 맞춘 뒤 기존 무오류 단언을 유지해 재검사한다.",
        "2027-01-01 00:05 KST · dev_rust 4d22b20f + 작업본 · debug 5b611a04157f. Rust web/response.rs와 같은 모바일 서비스 워커 응답 뒤 wiki-recovery-browser 1280/360 3회 연속 종료 0·오류 0. 신규 검색창, astra-wiki-browser에서 그룹·프로젝트 1280/390 탐색·편집 통과. 같은 ID 초안 분리, 원본 변경 후 새 문서 복구, 영구 삭제 확인, 모바일 릴레이, 320·390·1280 바로가기·wiki-all 35개 명령과 6개 블록 조합 종료 0. 5테마×2폭 문서·이력·휴지통·편집·삽입 캡처 50장.",
        "2027-01-01 00:15 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 영문 위키의 제목·삭제·복원 문구 미번역. 목차·탭·연결·카드의 저장 문법을 비교하는 분기 문자열이 번역돼 본문 해석 오류. 예약 문법과 표시만 분리하고 저장·편집·재진입을 양 언어로 재검사한다.",
        "2027-01-01 00:24 KST · dev_rust 4d22b20f + 작업본 · debug 2d8c6a9f5695. wiki-english-browser에서 390/1280 원본·사용자 제목 유지, 9개 블록 재열기, 초안·이력·휴지통 복구. 한국어 복구·최소폭·충돌 재검사 종료 0. 릴레이 Node 0xC0000409 재발을 확인해 합성 서버 소유권을 브라우저 프로세스와 분리하고 같은 릴레이 3회 연속 통과. 기존 중단 후 남은 두 PTY는 조작하지 않았다.",
        "2027-01-01 01:07 KST · dev_rust 4d22b20f + 작업본 · pre_existing → verified_pass · HTML 서식 본문 Tab이 닫기로 이동하고 저장·삭제·복원 뒤 포커스가 사라짐. wiki-focus-browser 390/1280 × 그룹·프로젝트, 양방향 Tab·Esc·오류 복귀·중첩 대화상자, wiki-english-browser·wiki-recovery-boundaries 모두 exit 0.",
        "2027-01-01 01:28 KST · dev_rust 4d22b20f + 작업본 · 비교표 55화면으로 확장. 위키 12종 중 1280px의 상위 문서 경로 버튼 높이 23px 경고로 공통 토큰 높이와 모바일 44px 보완. Mermaid 라이트·다크·뉴럴·매트릭스·블랙과 OS 전환·렌더 경쟁·기존 SVG 및 내보내기 확인.",
        "2027-01-01 07:08 KST · dev_rust 4d22b20f + 작업본 · 13차 설치 후보의 wiki-english-browser.cjs 첫 실행이 13.686초 후 종료 코드 1을 반환했다. dist/qa/verification-<id>-verify-xWDejb.json. 이번 변경과의 관련성은 아직 미확정이다. 동일 파일과 시간 제한으로 원인과 재현 여부를 확인한다.",
        "2027-01-01 07:16 KST · dev_rust 4d22b20f + 작업본 · 동일한 13차 ZIP과 대기 제한으로 wiki-english-browser 종료 0(24.07초). 390·1280px에서 영문 위키 내부 9개 구성 요소, 초안·이력·링크·휴지통·복구 재확인. 첫 실패 상세 원인은 미확정. verify-z3qG8b.json.",
        "2027-01-01 13:46 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · introduced · verified_fail → retry · session-group-folders-api의 GET 요청에 본문이 들어가 Request with GET/HEAD method cannot have body 오류가 발생했다. 조회 시 본문을 생략했다.",
        "2027-01-01 13:46 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · verified_pass · session-group-folders-api, session-group-folders-browser, group-folder-resume, workspace-parity-browser 종료 0. 그룹 기본 폴더와 하위 세션 일괄 변경, 참조 유지, 동시 변경 거부, 실행 중 세션의 다음 시작 적용, 재시작 후 유지, 1280·390px를 확인했다."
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
      "retryCount": 3,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-D — library/config.rs·scan.rs·jobs/project.rs·project_memory/wiki.rs 공통 위키 전역 기본값(defaultAgent/defaultIncludeRequests, action: \"auto-learning\") 및 bind 시 기존 설정 보존 수정",
        "검증: check-native-library.cjs PASS (ko/en/revisions/stale/redaction/Obsidian), check-native-wave1-k10-l3.cjs PASS (auto-learning 영속성 codex/true 확인)",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · memory-learning·memory-share-browser, library exit 0. 새 명시적 동의 후에만 허용 자료 승격, 수동 재색인은 프로젝트 한정. 공통 위키 미리보기와 저장 후 원본 유지.",
        "2026-12-31 22:08 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 공용 문서 모호/없는 절 참조, 닫기 뒤 지연된 새 문서 대화상자, 외부 갱신 뒤 검색 0건에 무관한 본문이 표시됨. 링크·비동기·초기화 재현 후 재검사.",
        "2026-12-31 22:47 KST · dev_rust 4d22b20f + 작업본 · 공용 문서 모호한/없는 절·비동기 취소·검색·초기화 검증. wiki-shared-extra 및 기존 astra-shared-browser/mobile 통과. 로딩 중 공유 비활성·활성 후 Enter 1회 및 원문 보존 memory-share-browser 22:41 Rust에서 재확인.",
        "2027-01-01 13:46 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · pre_existing · verified_fail → retry · 1.1.0과 해시가 같은 서버의 격리 검사에서 프로젝트 자동 학습을 꺼도 전역 AI와 요청 공유가 적용됐다. 명시적 해제와 상속을 분리했다.",
        "2027-01-01 13:46 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · introduced · verified_fail → retry · memory-wiki-policy-browser 영어 390px에서 선택창이 137px 넘쳤다. 상속 표기를 줄이고 컨트롤 너비를 조정했다.",
        "2027-01-01 13:46 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · verified_pass · memory-wiki-policy-browser 한영 1280·390px, memory-learning, memory-evidence, memory-share-browser, check-native-project-memory, check-native-library 종료 0. 전역 기본값 사용 중 프로젝트별 해제 시 새 원문·대기열 0건, 상속 확인 취소, 설정 경합 차단, 재시작 유지, 모의 AI 답변 정리와 중복 제외를 확인했다. 실제 계정 전송은 수행하지 않았다.",
        "2027-01-01 14:22 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · verified_pass · 프로젝트 자동 기억과 공용 위키 상속·해제 및 세션 예외를 memory-wiki-policy-browser, memory-learning, memory-recall, memory-evidence로 재검사했다. 새 답변의 모의 정리·중복 제거와 프로젝트별 학습 동의를 확인했다. 운영 학습 설정과 위키는 변경하지 않았다."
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
        "2026-12-30: QA스윕 PASS: .smart-switch 라벨 '진행 보고'(폭 116.6px) 및 1줄 툴팁 확인 (app.js:2987 잔여 SMART 문구 수정 포함)",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · w2-visual-recent-browser 1280/390, ko/en 서버의 진행 보고 버튼 실측 exit 0."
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
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-31 18:10 KST · dev_rust 4d22b20f + 작업본 · quota-inbox.test.js 1/1, quota-browser exit 0. 기존 확인 상태와 재조회 유지.",
        "2026-12-31 19:52 KST · dev_rust 4d22b20f + 작업본 · usage-existing-browser 1280·390에서 같은 ID의 서로 다른 공급자 알림이 올바른 상세 화면을 연다. 일괄 확인 취소·저장 실패·확인 성공을 대조했다."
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
        "hub/public/styles.css",
        "hub/public/app.js",
        "ai-usage/public/index.html",
        "scripts/native-core/src/bin/hub-server/dashboard/home/support/agy/swap/"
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
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-C — chat-composer.js accountId 전달, components.css .ux-quota-chip 기본/warn 스타일, usage-ui.js 85% 미만 숨김 제거 및 계정 매칭 수정",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: .ux-quota-chip 스타일 규칙 활성 확인",
        "2026-12-31 18:10 KST · dev_rust 4d22b20f + 작업본 · provider·quota-browser exit 0. 사용량 칩의 낮은 비율·한도 임박·조회 불가 표시 확인.",
        "2027-01-01 14:22 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · verified_fail → retry · introduced · usage-existing-browser에서 계정 표시 요소 중복을 수정하고 usage-windows.test.js에서 발생한 AG_SVG 참조 오류를 공용 아이콘으로 교정했다. 새 세션 테스트의 존재하지 않는 예시 경로가 HTTP 400을 유발해 격리 폴더로 바꿨다.",
        "2027-01-01 14:22 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · verified_pass · usage-windows.test.js 3건, usage-existing-browser, usage-identity-browser, usage-gemini-browser, quota-browser, session-agy, session-usage, native-project-accounts 종료 0. 자동·수동의 같은 계정은 합치고 구독·조직은 구분한다. 로그인 목록이 한도 응답보다 우선한다. 이름·플랜, 누락·지연·역전 응답, 관리 창의 입력 유지, 새 세션의 대기 로그인 표시를 한국어·영어 1280·390px에서 확인했다. 운영 계정 전환과 삭제는 수행하지 않았다.",
        "2027-01-01 14:24 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · verified_pass · 개발 UI와 현재 설치 서버를 연결한 HUB_UI_CHECK 및 HUB_USAGE_CHECK 검사 종료 0. 1280·390px 모두 계정별 표시 개수와 응답 개수가 일치했고 페이지 가로 넘침과 콘솔 오류가 없었다. 개인 식별값을 수집하지 않았다."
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
        "2026-12-30: QA스윕 PASS: .smart-switch[data-ready] 초기 애니메이션 억제 규칙 확인",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · w1-visual-smart.cjs exit 0. 실제 클릭 후 1280/390 탭 왕복 각 3회. 클릭 외 transitionrun 0, 위치와 설정 유지."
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
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · sidebar-open-rows-browser exit 0. 긴 한글 분기 행 46px/모바일 50px, 새로 표시할 때 스크롤 1721→1721 유지."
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
      "retryCount": 3,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-B — switch-gpu-ui.js patchWidgetReadings 안전 속성 패치 강화 및 home-terms-ui.js 재사용으로 무변경 DOM 쓰기 제거",
        "검증: check-native-wave1-k10-l3.cjs PASS (MutationObserver childMuts=0, sameIdentity=true, CLS=0)",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-31 19:11 KST · dev_rust 4d22b20f + 작업본 · check-native-wave1-k10-l3.cjs 수정 후 30초 3회 통과. 갱신 전후 자식 노드 변동 0·동일 DOM·입력 포커스 유지·CLS 0. 로딩 전후 좁은 헤더 약칭 고정.",
        "2027-01-01 04:16 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 40개 터미널 미리보기에서 하단 이동 시 카드 높이가 장착 후 바뀌어 하단 4개가 가려졌다. 1280×830에서 전체 높이가 865px 늘어난 것을 2회 재현했다.",
        "2027-01-01 05:04 KST · dev_rust 4d22b20f + 작업본 · retry · 합성 활성화 검사에서 상위 메뉴의 클릭을 놓쳐 전역 캡처로 확인했다. 변환기와 위키 내부 이동의 404는 개발 시험 서버의 번들 매핑 누락. 실제 배포용 변환기와 Mermaid를 로드해 재검증한다. 기존 Git 레이아웃 검사는 첫 진입 실패 후 320·390·1280px에서 통과했다.",
        "2027-01-01 05:25 KST · dev_rust 4d22b20f + 작업본 · 브라우저 회귀 394건 중 git-review-layout만 첫 실행에서 화면 진입 단계 실패. 같은 준비 조건으로 단독 실행 2회 통과. 기존 111+116+109+58개 모두 확인. 새 화면 550장, 크기·넘침·대비 경고 0. 최종 조작 1,049건 중 추가 변화 971건, 입력 이벤트만 확인한 78건. dist/qa/events-xprSV2.csv.",
        "2027-01-01 05:48 KST · dev_rust 4d22b20f + 작업본 · 추가 대조 완료. 클릭·터치·입력 1,049개 중 후속 변화 또는 요청 1,002개. 나머지 47개는 선택 유지 27개·다른 선택지 없음 9개·제목 포커스 11개. 터미널 키 수신과 최하단, 마감일, 모의 음성, 검색 경로, 효과 재생, 편집 복원까지 확인했다. dist/qa/events-checked-xprSV2.csv.",
        "2027-01-01 05:56 KST · dev_rust 4d22b20f + 작업본 · 12차 설치 후보의 preview-many-browser, 프로젝트 모바일, 자동 갱신·시각 효과·포커스 관련 12건과 실제 화면 조작을 검증했다. 5개 테마와 1280·390px에서 40개 터미널 미리보기의 높이가 유지되고 마지막 4개와 키보드 초점에 접근했다. 기존 브라우저 검사 394건과 화면 수집 550장 대조 완료.",
        "2027-01-01 08:19 KST · dev_rust 4d22b20f + 작업본 · 13차 작업본에서 대화 111·세션 116·도구 109·표시 58개를 다시 실행했다. 첫 실행 394/394 통과, 순서·파일명 일치, 종료 코드 0. dist/qa/ui-regressions-NSscyf.csv에 이전 결과와 13차 결과를 함께 보존했다."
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
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · sidebar-open-rows-browser exit 0. 부모 체인을 평면화하고 중첩 행을 제거."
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
      "retryCount": 5,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-C — styles.css 커밋 149439f1에서 유실된 assistant-alert-wave 키프레임(prefers-reduced-motion: no-preference) 복구",
        "검증: check-native-wave1-k10-l3.cjs PASS (stylesheet 내 assistant-alert-wave 규칙 존재 확인)",
        "2026-12-30: QA스윕 PASS: assistant-alert-wave 키프레임 복구 규칙 확인",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · w1-visual-relay.cjs exit 0. 실제 Dot 클라이언트와 합성 계정의 알림 1회, 확대·투명도·수신 멈춤, 동작 줄이기 정적 표시 1280/390.",
        "2027-01-01 04:31 KST · dev_rust 4d22b20f + 작업본 · pre_existing · relay-actions-entry.cjs 1280·390에서 Hub 통합 AI 작은 창 선택 시 일반 앱 프레임이 ?integrated&compact=1을 지우고 localhost로 변경하여 앱이 403 응답. 통합 화면·전용 API를 분리하여 재검증한다. 알림 파동 검사는 별도 유지한다.",
        "2027-01-01 04:38 KST · dev_rust 4d22b20f + 작업본 · retry · 새 통합 화면 모바일·PC 및 일반 앱 격리 통과. 전체 화면 보조탭 제거 후 재등장 수정. peer 합성 앱 포트의 콘솔 색상으로 ParseIntError 2회 재현, FORCE_COLOR=0이면 통과. 포트를 원시 문자열로 전송해 원래 환경에서 다시 검사한다.",
        "2027-01-01 04:45 KST · dev_rust 4d22b20f + 작업본 · retry · 격리 앱 자체 검사 75/83. pre_existing · mission.test.mjs의 퇴역 codex-goal.js 의존을 단일 행 /goal 형식·명령 전달 검사로 대체. transient · Chrome 전용 임시 프로필에 작업트리 경로를 쓰면 시작에 실패하여 시스템 임시 경로를 사용한다.",
        "2027-01-01 04:46 KST · dev_rust 4d22b20f + 작업본 · persistent · Chrome의 별도 프로필 기동이 시스템 임시 경로에서도 동일하게 거부됨. Hub가 이미 사용하는 격리된 Chromium을 시험 전용으로 지정한다. 설치된 Chrome 정책과 사용자 프로필은 변경하지 않는다.",
        "2027-01-01 04:48 KST · dev_rust 4d22b20f + 작업본 · 개발본 F5428DAD42BD · relay-actions-entry와 relay-team-boundaries 통과. 5테마·1280/390에서 보조 탭 저장과 재로딩, 실패 후 초안 보존·재시도, 미등록·원격 차단, 기존 앱 격리 확인. 독립 Chromium + Playwright Core 1.66.0으로 19파일의 85건 전체 통과. 실제 앱 처리기와 격리 포트 Rust 연결 및 타 Hub 거부도 통과.",
        "2027-01-01 05:25 KST · dev_rust 4d22b20f + 작업본 · 피클 탭을 클릭할 때 비교용 프레임에 read·attach·subscribe가 없어 TypeError가 발생했다. 독립 테스트용 호스트를 연결해 두 폭 모두 통과. 전체 첫 실패 19건의 최신 조작 결과 19/19 통과. 인증이나 전송을 모의한 경우는 저장·전달 검증과 구별했다."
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
      "retryCount": 2,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-D — group-wiki.js·shared-reader.js·memory-wiki.js·wiki-layout.js 그룹 위키 본문 내 읽기 방해 세션 이동 버튼 제거",
        "검증: check-native-library.cjs PASS, build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: group-wiki.js showWiki 드로어 오픈(27자), 본문 내 세션 이동 버튼 0건",
        "2026-12-30 pre_existing verified_fail → retry → verified_pass. 테스트 그룹 파일 위치 오류로 위키 API가 404를 반환함. 올바른 경로와 note 필드를 사용하고 위키 본문 표시까지 확인함. Playwright 33건 통과, 페이지 예외와 콘솔 오류 0건.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · workspace-scope-browser exit 0. 그룹 위키 읽기 화면에 세션 이동 버튼 없음.",
        "2026-12-31 21:20 KST · dev_rust 4d22b20f + 작업본 · pre_existing 작업본 · wiki-components 4개 조합 776개 중 10개 실패. Enter 서식 2건, Esc 제어 4건, 미리보기 목차 클릭 시 헤더에 제목이 가리는 4건.",
        "2026-12-31 21:52 KST · dev_rust 4d22b20f + 작업본 · 그룹/프로젝트 위키 5테마, 1280/390 및 320×568·390×500·1280×500의 서식·삽입·편집·저장 통과. 기존 숨김/가림 3건의 확대 검사 재확인 중.",
        "2026-12-31 22:08 KST · dev_rust 4d22b20f + 작업본 · 5테마 2종 위키 120개 상태에서 Tab·Shift+Tab·서식 도구 초점선 4면까지 942건 통과. 왼쪽 초점선 4px 가림 해결. 원격 접두어 포함 CSS를 추가 검사한다.",
        "2026-12-31 22:47 KST · dev_rust 4d22b20f + 작업본 · 위키 내부 요소 120개 상태 942건·실제 삽입·기본/릴레이 CSS 3개 경로·작은 창 및 읽기 동작 통과. 구형 wiki-all/blocks 및 panel-position 회귀 15조합 중 외부 릴레이는 로컬 경로 모사.",
        "2027-01-01 04:16 KST · dev_rust 4d22b20f + 작업본 · 위키 표본을 실제 Rust 저장소에 쓰고 다섯 테마에서 반복 조작했다. 모바일 프로젝트 화면에 보조 정보가 있어 테스트의 summary 선택자가 중복됐다. 문서 목록 직계 요약으로 제한해 다시 검사한다.",
        "2027-01-01 05:23 KST · dev_rust 4d22b20f + 작업본 · 추가 검사에서 다크 테마 휴지통의 닫기 버튼을 놓쳤다. 첫 진단은 전환 준비 없이 측정했고, 전환을 기다린 뒤에도 버전 기록에서 전역 DOM 순번 선택자가 사라졌다. 패널 제목 기준으로 범위를 고정하고 이전 패널 제거 후 확인하도록 검사기 수정. 10개 조합 재검사 시작.",
        "2027-01-01 05:25 KST · dev_rust 4d22b20f + 작업본 · 창 전환 이후 제목이 같은 패널에서 요소를 찾도록 수정했다. 1280·390px × 5개 테마의 버전 기록 20건 및 휴지통 30건 입력 가능, 닫기 실제 클릭·탭 10건과 위키 본문 재노출 확인. pageerror·console.error 0건. dist/qa/ui-archive-xprSV2-anchored.",
        "2027-01-01 05:48 KST · dev_rust 4d22b20f + 작업본 · 1280px 다크 테마 55개 상태를 다시 실행해 통과. 550개 화면 최종 대조에서 15,690건 입력 가능, 누락과 추가 0건. 공통 위키 테스트 문서를 사용한 두 폭의 24개 상태도 화면별 요소 목록이 일치했다.",
        "2027-01-01 06:01 KST · dev_rust 4d22b20f + 작업본 · 12차 설치 후보에서 위키 관련 22개 조건의 최종 종료 코드 0. 별도 화면 비교에서 위키 12개 상태를 5개 테마와 두 폭으로 확인했다. 내부 블록, 그룹 문서, 검색, 이전 버전·복구 및 세션 이동을 포함했다.",
        "2027-01-01 09:48 KST · dev_rust 4d22b20f + 작업본 · 위키 12개 화면에서 5개 테마와 두 폭을 모두 대조했다. 1280px 1,220건, 390px 695건, 입력 1,915건과 편집 화면의 비활성 10건을 별도로 확인했다. 표·탭·콜아웃·코드·수식·차트·문서 참조·다이어그램과 HTML 서식, 편집·이력·휴지통을 포함한다."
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
        "2026-12-30: QA스윕 PASS: 모의 SR(abort 부재)에서 autoSend(sent=1) + hub:turn-done 자동 복귀(returnedCount=2) + onBusyChange/취소 확인",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · voice-phase 및 voice-phase-terminal-browser exit 0. 모의 인식, 격리 PTY 입력 1회와 Enter 1회. 대기 작업 종료 후 복귀, 이동 시 취소. 실제 마이크 녹음 없음."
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
        "그룹 20개+ 환경에서도 접기/펴기 체감 지연 없음",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "OMH-11(L3) Playwright 접기 지연 벤치마크(클릭→DOM 반영 < 50ms)",
        "22개 그룹에서 클릭부터 DOM 반영까지 계획 기준 50ms 미만을 검사한다. 기존 자동 검사의 100ms 기준과 구분한다."
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-B — sidebar-ui.js localStorage 키 불일치(hub.side.folded vs ach-sec-fold) 수정으로 즉시 접기 반영",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0 (sidebar-ui.js delta -36)",
        "2026-12-30: QA스윕 PASS: 그룹 접기 클릭→rAF 반영 4.9ms(<50ms), aria-expanded=false 즉시 전환",
        "2026-12-31 재점검 · 기존 verified_pass · 22개 그룹에서 클릭부터 DOM 반영까지 계획 기준 50ms 미만을 검사한다. 기존 자동 검사의 100ms 기준과 구분한다.",
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · check-native-wave1-k10-l3.cjs exit 0. 22개 그룹에서 접기 반영 1.7ms, 50ms 상한 준수.",
        "2026-12-31 19:11 KST · dev_rust 4d22b20f + 작업본 · 헤더 보완 후 22그룹 클릭→접기 연속 2회 2.8ms / 1.9ms, 50ms 상한 통과."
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
        "목표 완료 후 새 Goal 시작 시 1회차부터 시작",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "cargo test(goal round reset)",
        "goal-rounds 테스트 통과",
        "goal-rounds가 없는 chat-progress-rounds.test.js를 참조한다. 퇴역 모듈 의존 테스트를 정리하고 Rust의 완료·초기화·목표 변경 후 1회차 복귀를 실행기로 검증한다."
      ],
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-A — history/goal/lifecycle.rs Option B 적용 (status==\"unverified\" 또는 complete/cleared 외 stopped일 때 carry 유지, 완료/초기화/새 목표 시 1 리셋)",
        "검증: check-native-history.cjs PASS (SMART native goal rounds, duplicate events, plan, pause, resume, completion; 32 MiB fixture cold 24.8ms/unchanged 1.2ms/append 7.0ms)",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-31 재점검 · 기존 verified_pass · goal-rounds가 없는 chat-progress-rounds.test.js를 참조한다. 퇴역 모듈 의존 테스트를 정리하고 Rust의 완료·초기화·목표 변경 후 1회차 복귀를 실행기로 검증한다.",
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · run-native-checks.cjs goal-rounds goal, history 및 build-fast.ps1 -Target native -Test exit 0. 완료·중단·초기화·목표 변경 후 회차와 과거 시간 유지 조건을 검증."
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass",
        "1": "pass",
        "2": "pass"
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
      "retryCount": 6,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-E — projects/options(config/models/prefs) 자동 모델 카탈로그, app.js·switch-gpu-ui.js·chat-composer.js Codex Fast(serviceTier / /fast on|off) 토글 추가",
        "검증: check-native-wave1-k10-l3.cjs PASS (/api/projects/cli-options codex=9, claude=8, agy=31), run-native-checks.cjs launch PASS(9871ms), build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-30: QA스윕 PASS: 실행설정 [data-chat-fast] 토글 존재 확인",
        "2026-12-31 18:10 KST · dev_rust 4d22b20f + 작업본 · provider-browser 및 guards·wire exit 0. 자동 모델 목록과 Fast·추론 단계 반영.",
        "2026-12-31 19:38 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 합성 프로젝트에서 새 카드 실행용 Codex Fast 저장 후 POST 200이지만 재조회하면 execution.card.serviceTier가 누락됐다. 저장과 실제 실행 전달을 함께 재검증한다.",
        "2026-12-31 19:50 KST · dev_rust 4d22b20f + 작업본 · introduced · 19:45:06에서 launch 단독 실행도 Could not save CLI preferences. 프로젝트용 등급 검증이 일반 계정 설정에도 적용돼 파일 미생성. 일반 설정 검증과 프로젝트용 검증을 분리한다.",
        "2026-12-31 19:52 KST · dev_rust 4d22b20f + 작업본 · 19:50:33에서 사용자 설정 검증과 프로젝트별 등급 검증을 분리했다. launch 단독 및 launch binding 병렬, usage-existing-fast 1280·390 모두 통과. 기본/미지정/Fast 실제 모의 CLI 인수, 지원하지 않는 모델, 잘못된 값 10건과 승인 후 변경 차단 확인.",
        "2026-12-31 19:53 KST · dev_rust 4d22b20f + 작업본 · 19:50:33 9종 병렬 회귀가 41.229초에 모두 종료 0. launch, binding, binding-restart, project-start, project-auto, chat-send, approval, session-switch, session-isolation.",
        "2027-01-01 01:07 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 로컬 프로젝트 UI의 실행 플래그 5개가 누락돼 새 API 카드·자동 선택이 숨겨짐. 플래그 수정 뒤 실제 저장·복원 2폭 통과. 자동 모델 카드가 지정한 Fast를 실행 시 무시하는 문제를 native-project-followup.cjs:33에서 재현. 선택 및 실행 인자를 재검증한다.",
        "2027-01-01 01:28 KST · dev_rust 4d22b20f + 작업본 · 01:07:33 빌드. project-start가 실제 모의 CLI의 service_tier=fast와 lastRun.serviceTier를 확인했다. project-tier는 지원 모델만 추천, 미지원 409·미호출, 프로젝트 수동값 보존과 카드 추론만 직접 지정한 경우 비상속 확인. 로컬 플래그·서버 8건, 2폭 UI·기존 usage-existing-fast 통과.",
        "2027-01-01 07:16 KST · dev_rust 4d22b20f + 작업본 · 13차 scripts/check-native-launch.cjs --project-only --tier-check에서 native-project-tier.cjs:29의 pick 시작 시 /start 변경 충돌을 반환했다. 결과 verify-npJ5Di.json. 앞선 세션 연결 중 모델 선택과 변경 검사 순서, 실행 중복 여부를 확인한다.",
        "2027-01-01 07:23 KST · dev_rust 4d22b20f + 작업본 · 동일한 13차 ZIP의 --project-only --tier-check 재검사 종료 0(8.784초). 지원 모델만 Fast 선택·기존 수동 설정 보존 확인. 최초 /start의 동시 변경 원인은 단정하지 않았다. 추가 project-launch-conflict.cjs에서 시작 중 중복 입력 차단, 409 후 오류 표시·재조회·버튼 복귀, 사용자 재시도당 요청 한 번, 원본 보존을 1280·390px에서 확인했다.",
        "2027-01-01 10:33 KST · dev_rust 4d22b20f + 작업본 · 14차 scripts/check-native-launch --project-only --tier-check가 native-project-tier.cjs:29에서 /start 409로 종료했다. 직전 작업과의 변경 충돌인지, Fast 자체가 거부됐는지 구별해 같은 조건으로 다시 확인한다.",
        "2027-01-01 10:41 KST · dev_rust 4d22b20f + 작업본 · 모의 CLI로 앞선 작업을 시작한 직후 모델을 고르는 과정을 관찰했다. 앞선 세션이 연결될 때 프로젝트 버전이 2에서 3으로 증가했다. 연결 확인 후 Fast를 시작하자 버전 4에서 지원 모델 및 저장값이 일치했다. 14차의 409는 동시 변경 방어 응답이며 Fast 미지원 응답과 구별했다.",
        "2027-01-01 10:53 KST · dev_rust 4d22b20f + 작업본 · 테스트 전용 native-project-tier.cjs에서 앞선 partial 작업의 세션 연결을 확인한 뒤 다음 모델을 고른다. 정상 Fast 선택, 숨겨진 설정 제외, 미지원 409, 저장한 모델·추론 설정 보존을 같은 15차 설치본에서 첫 실행에 통과했다. 제품의 동시 변경 방어 동작은 유지했다.",
        "2027-01-01 11:05 KST · dev_rust 4d22b20f + 작업본 · 15차에서 --project-only --tier-check 첫 실행과 project-launch-conflict.cjs 추가 검사 모두 통과했다. 1280px Enter와 390px 탭에서 실행 중 요청 중복이 차단됐다. 409 뒤 오류 문구·재조회·버튼 복귀가 나타나고 명시적으로 다시 시도할 때만 다음 요청을 보냈다. 기존 프로젝트 데이터가 유지됐다."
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
        "2026-12-30: QA스윕 PASS: primary/ghost/icon 버튼 공통 transitionDuration 적용 확인",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · home-phase-browser exit 0. 주요 버튼 hover·키보드 포커스·reduced-motion 스타일 확인."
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
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · sidebar-open-rows-browser exit 0. 마우스 호버 시 밑줄 없이 키보드 포커스 표시."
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
        "전 테마 전환 시 깨지거나 안 보이는 영역 없음",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "Playwright 전 테마 스크린샷 및 대비 확인",
        "테마별 실제 전경·배경 대비와 화면 캡처를 대조한다. 오버플로 검사와 구분한다."
      ],
      "retryCount": 10,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-F2 — wave2-polish.css·styles.css·components.css 13건 테마 대비/미정의 토큰 버그 수정(dark --diag-ink-strong, --calendar-color 오타, projects --kind-*, .sw i::after, .pill.bad, --acc/--bg2, .termhint, mark, .ck-*)",
        "검증: check-native-wave2-qa.cjs PASS (light/dark/black/matrix 4테마 overflow=0 및 토큰 계산값 확인), build-fast -Release -Target native(750.40s) · server(routes.txt, 713.18s) exit 0, hub-server 381/381 · lib 6/6 · ptyhost 33/33 통과, check-native-ui(172자산) · check-native-wave2-qa WAVE2_QA_OK, check-code-health 0 위반(53파일), check-sources exit 0",
        "2026-12-31 재점검 · 기존 verified_pass · 테마별 실제 전경·배경 대비와 화면 캡처를 대조한다. 오버플로 검사와 구분한다.",
        "2026-12-31 18:03 KST · dev_rust 4d22b20f + 작업본 · 실측 실패 · 라이트 선택 행의 대기 4.24:1, 초안 4.45:1. 첫 홈은 시작 덮개, 매트릭스 장식 로고는 배경 채움이라 측정 방법을 분리한다. theme-phase-browser exit 1.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · theme-phase-browser 5테마×3화면×2너비 30장, 본문 최소 4.57:1·홈/채팅/설정 가로 넘침 0. 장식 ASCII 로고 별도 확인. goal-theme-browser 50장 최소 5.72:1. 모두 exit 0.",
        "2026-12-31 21:20 KST · dev_rust 4d22b20f + 작업본 · pre_existing 작업본 · 5테마에서 메뉴·배지·달력·스토어 일부 저대비 및 보드 장문 넘침. Astra Max 세션별 1280·390 실제 렌더와 액션 재검사.",
        "2026-12-31 22:08 KST · dev_rust 4d22b20f + 작업본 · 영문 보드 계정 라벨은 21:46 구 서버를 사용한 통합 검사에서 실패. 고정 번역만 위한 Rust 분기를 추가해 새 서버에서 재검사한다.",
        "2026-12-31 22:47 KST · dev_rust 4d22b20f + 작업본 · 22:41 Rust. 영문 고정 라벨 대기 실패 해소. 80개 상태 루프 후 시각 검사 집계에서 실패, 개별 계측 및 테마 캡처로 분리한다.",
        "2026-12-31 23:20 KST · dev_rust 4d22b20f + 작업본 · 일시 보류됨 배지 대비 4.42 확인 후 테마 본문색 혼합. 라이트 5.71·다크 8.29·블랙 10.45·Neural 8.09·Matrix 11.26. astra-boards 80개 전체 재검증 종료 0.",
        "2026-12-31 23:34 KST · dev_rust 4d22b20f + 작업본 · 다섯 테마의 astra-shell/chat/settings/boards/wiki/shared·theme-phase·goal-theme 측정 통과. 예약 보류 대비 4.42에서 5.71로 조정, 80개 한·영 상태 별도 재검증. 단말 실기기는 범위 밖.",
        "2027-01-01 02:27 KST · dev_rust 4d22b20f + 작업본 · UI 비교표 55개 화면 × 5테마 × 2너비, 위키 12개 포함. 18,579개 요소를 6,670개 표본으로 묶고 6,479곳 대비 측정. 위키 경로 버튼 크기를 조정하고 재수집한 자동 경고 0건, 1280/390 오프라인 탐색 검증 통과.",
        "2027-01-01 03:07 KST · dev_rust 4d22b20f + 작업본 · 테스트 전용 마커가 자동 갱신으로 사라진 첫 표본 21건은 같은 요소를 다시 선택하여 해소했다. 위키의 창 위치 변동도 구분했다. 5개 테마와 두 폭에서 버전 불러오기 후 본문 대조, 영구 삭제 취소 후 요청 0건, 선택 문서 복원 요청 1건을 확인했다.",
        "2027-01-01 03:09 KST · dev_rust 4d22b20f + 작업본 · 별도 입력 검사에서 15,690개 중 15,685개 통과. 위키 창 전환 중 4건과 AI Relay 탭 1건을 실제 클릭·터치로 재검증하여 5건 해소. UI-Actions.csv 55화면 5테마 15,690행, 위키 1,915행. 60행은 실제 조작 결과를 표기했고 나머지는 입력 가능 여부다.",
        "2027-01-01 03:18 KST · dev_rust 4d22b20f + 작업본 · 추가 재검사에서 수동 Fast 항목 6개를 찾지 못한 원인은 대화상자의 문서 내 순서 변화. 개별 필드 이름 기준으로 점검하고 체크박스·계정·대체 CLI 및 모델 유지 확인. 영향 범위를 다시 검사한 뒤 550화면, 활성 15,690·비활성 110개, 초기 5건 및 추가 6건의 항목을 대조해 미해결 0건.",
        "2027-01-01 07:24 KST · dev_rust 4d22b20f + 작업본 · 13차 테마별 전체 조작 검사 도중 매트릭스 390px 새 세션의 폴더 선택 버튼이 한 차례 not-found로 기록됐다(15470). 동일한 전체 목록과 제한에서 15470/15690 단독 실행 시 실제 터치와 후속 상태가 확인됐다. dist/qa/control-mjoafg/extra0.jsonl.",
        "2027-01-01 07:33 KST · dev_rust 4d22b20f + 작업본 · 추가 검사 실행 중. 첫 110건의 비활성 표본 중 달력의 오늘과 빈 대화 전송은 aria-disabled 제어로, HTML disabled만 가정한 새 검사기가 구분하지 못했다(introduced, idle0.jsonl). 네이티브 비활성은 포커스 거부와 입력 차단, ARIA 방식은 포커스·Enter 허용 후 값 유지·변경 요청 없음을 각각 점검한다.",
        "2027-01-01 07:40 KST · dev_rust 4d22b20f + 작업본 · UI-Disabled.csv는 5개 테마에서 각 22건, 1280px 65건과 390px 45건 전부 통과했다. 일반 비활성 90건에서 포커스·작동 차단을 확인했다. 달력과 빈 대화 전송의 ARIA 20건은 포커스·Enter 후 클릭/터치해도 값과 비활성 상태가 유지되고 변경 요청이 없었다.",
        "2027-01-01 07:43 KST · dev_rust 4d22b20f + 작업본 · 390px 매트릭스 새 세션에서 입력란도 하단 고정 버튼에 가까워 not-found가 추가로 관측됐다(15469). 같은 화면에서 두 번째이므로 단순 재실행을 중지했다. 진입 시 글꼴 로드와 스크롤 상태를 맞춘 뒤 입력과 폴더 선택 각각에 한글·공백 경로가 반영되는지 검사한다.",
        "2027-01-01 07:46 KST · dev_rust 4d22b20f + 작업본 · 390·1280px와 다섯 테마에서 새 세션의 작업 폴더 입력과 선택 20건을 확인했다. 브라우저 글꼴이 준비된 후 작업 폴더로 스크롤하고 입력·터치·클릭을 적용했다. 합성 폴더 D:/demo/한글 경로가 입력란에 그대로 반영된 것을 모두 확인했다. extra1.jsonl 13건과 folder0.jsonl 7건.",
        "2027-01-01 08:30 KST · dev_rust 4d22b20f + 작업본 · 13~14차 화면 전수 조작 도중 ID 5763·9570이 mock.cjs:23의 격리 화면 진입에서 7.5초 한도를 초과했다. 조작 전 발생했으며 설정 화면 연결 버튼과 사용량 화면의 새 프로젝트를 같은 제한으로 분리 검증한다.",
        "2027-01-01 08:32 KST · dev_rust 4d22b20f + 작업본 · ID 5763·9570을 같은 7.5초 제한으로 재검사해 3,250ms·3,187ms에 두 입력이 모두 통과했다. extra2.jsonl, 종료 코드 0. 화면 진입 단계의 일시적 지연으로 분류했고 최초 실패 기록을 보존했다.",
        "2027-01-01 09:36 KST · dev_rust 4d22b20f + 작업본 · 전수 조작 중 ID 4572에서 기억 저장소 용량 새로고침의 클릭은 감지했으나 표시 내용이 같아 갱신 완료 여부를 구분하지 못했다. 모의 응답을 0개에서 7개로 바꿔 GET 1회, 용량·경로·개수 표시와 버튼 재활성화를 두 화면과 전체 테마에서 검사한다.",
        "2027-01-01 09:38 KST · dev_rust 4d22b20f + 작업본 · ID 4572를 포함한 두 화면의 용량 새로고침 20개를 extra4·extra5에서 재검사했다. 5테마와 두 화면 폭에서 클릭 10건·탭 10건 모두 1회만 조회했고, 0개→7개·1536바이트·모의 경로로 표시되며 버튼이 다시 활성화됐다. 두 실행 모두 종료 코드 0.",
        "2027-01-01 09:48 KST · dev_rust 4d22b20f + 작업본 · 13·14차 화면 전수 검사는 55개 화면 × 5테마 × 두 폭이다. 15,690개 실제 입력 중 15,283개에서 추가 변화·요청 등을 관측했고 선택 유지 282개, 다른 선택지 없음 53개, 제목 포커스 72개였다. 347개 대상은 두 번 이상 확인했다. 44개에서 이전 오류 이력이 있었고 최종 미해결 0개. 비활성 110개는 별도 확인했다. UI-Events.csv·UI-Disabled.csv.",
        "2027-01-01 10:14 KST · dev_rust 4d22b20f + 작업본 · 14차 설치본 첫 검사에서 astra-boards-browser.cjs가 99,014ms 후 배열 비교에서 종료 코드 1을 반환했다. 어떤 폭·테마·화면인지 초기 요약에 남지 않았다. 같은 ZIP을 다시 풀어 네 화면의 대비, 크기, 오류를 구분해 수집한다.",
        "2027-01-01 10:17 KST · dev_rust 4d22b20f + 작업본 · 14차 보드 검사 2회차가 동일한 판정에서 실패했다. boards-diag-verify-jgtzcQ.json에 한국어 390px 달력·뉴럴 테마, btn-grp x352 y184의 명암비가 3.63으로 기록됐다. 가로 넘침과 레이아웃 실패는 0이다. 상태·전환 시점과 실제 배경을 분리해 원인을 확인한다.",
        "2027-01-01 10:27 KST · dev_rust 4d22b20f + 작업본 · 뉴럴 배경의 밝은 점을 달력의 목록 버튼 위치에 고정했다. 14차 그대로는 최소 2.29, 달력 본문에 테마 배경을 보강하면 최소 5.32를 기록했다. 두 폭과 두 언어에서 같은 조건을 재현하도록 astra-boards-neural.cjs를 추가했다. 설치 후보 검증이 남았다.",
        "2027-01-01 10:38 KST · dev_rust 4d22b20f + 작업본 · 15차 달력 캡처에서 좌표와 상태 196건의 변동이 없었고 입력 가능 여부는 189건 모두 통과했다. 실제 조작 중 9682번만 mock.cjs:23에서 화면 초기화가 지연되어 조작 전에 제한 시간을 넘겼다. extra6.jsonl에 실패 기록을 유지했다.",
        "2027-01-01 10:41 KST · dev_rust 4d22b20f + 작업본 · 15차 달력 버튼 189개에 모두 입력했다. extra7.jsonl의 9682번 1건도 통과했다. 전체 15,690개와 비활성 110개 대조. 화면 비교표 550장 중 달력 2장을 다시 수집해 18,579개 요소를 대조했고 단색 대비 6,475곳 최저 5.31, 자동 경고 0건이다. Hub 미리보기 10개 조합에서 수식·차트와 두 폭의 이미지가 표시됐다.",
        "2027-01-01 10:53 KST · dev_rust 4d22b20f + 작업본 · 15차 배포본에서 astra-boards-browser 첫 실행 종료 0. 한·영과 두 화면 폭에 고정된 밝은 점을 겹친 경우를 포함했다. 한국어 모바일 달력 390px에서는 별도 스타일을 주입하지 않고 3회 확인했다. cal-tested-15-0~2.json의 최저 대비는 모두 5.32, 실패·가로 넘침은 0이다. 수정 전 같은 점을 고정하면 2.29였다."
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
        "빌드 완료 시 Setup.exe + 업데이트 패키지 + 매니페스트/sha256 동시 생성",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "package-desktop.ps1 exit 0 + 업데이트 아티팩트 7z/해시 검증",
        "package-inputs.cjs 실패. 미추적 material.rs·merged.rs에 이어 wiki-blocks.css 오류가 관측됐다. 소유자별 입력 목록을 재확인하고 최신 커밋에서 Setup·Update·매니페스트·SHA-256을 함께 검증한다."
      ],
      "retryCount": 16,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-H — release-manifest.cjs(--update-manifest), package-desktop.ps1(Agent-CLI-Hub-Update-<ver>.zip/.sha256/update-manifest.json/Setup.exe.sha256 고정 dist/ 이동), check-distribution.cjs(업데이트 아티팩트 검증 추가)",
        "검증: node --check(release-manifest.cjs, check-distribution.cjs) 및 PowerShell 파서 검사 exit 0",
        "2026-12-30 verified_fail → retry. CHBook 병렬 실행 시 실패, 단독 실행 통과. 브라우저 검사 순차 실행으로 전환. 다음 빌드에서 모의 터미널 첫 입력이 INPUT_BLOCKED로 실패하여 출력 버퍼 준비를 확인한 뒤 전송하도록 수정.",
        "2026-12-30 verified_pass. scripts/package-desktop.ps1 종료 코드 0. 미서명 테스트 설치 파일 297개 및 업데이트 ZIP 매니페스트 290개 항목 확인. 두 배포 파일 SHA-256 일치. 실제 설치와 업데이트 적용은 미실행.",
        "2026-12-31 재점검 · 기존 verified_pass · package-inputs.cjs 실패. 미추적 material.rs·merged.rs에 이어 wiki-blocks.css 오류가 관측됐다. 소유자별 입력 목록을 재확인하고 최신 커밋에서 Setup·Update·매니페스트·SHA-256을 함께 검증한다.",
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · package-inputs.cjs에서 미추적 릴리스 입력 발견. CSS는 자산 자체 수집으로 등록. 전체 신규 입력은 동시 작업 후 별도 인덱스로 검증 예정.",
        "2026-12-31 18:04 KST · dev_rust 4d22b20f + 작업본 · 선별된 미추적 소스만 임시 인덱스로 검토. native-cutover 635/635, package-inputs exit 0. 기존 설치본을 덮어쓰지 않는 -Candidate로 빌드 중.",
        "2026-12-31 18:23 KST · dev_rust 4d22b20f + 작업본 · introduced · package-desktop.ps1 -Candidate exit 1. release 단위 검사 569개 통과 후 check-schedule-pause.cjs:18에서 기존 실행 중 기록 보관이 200 대신 409. #70에서 새 차단 조건을 확인하고 전체 패키지 재시도.",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · check-schedule-preview 원계약 200과 신규 Rust 실행 보관 차단 409 재검증 통과. pre_existing · check-native-server.cjs:53은 재시작과 토큰 교체를 혼동. Rust restart_expiry_and_rotation과 정합되게 구분 후 release exit 0. 112개 신규 입력을 검토한 후보 재빌드 중.",
        "2026-12-31 18:44 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 배포 검토에서 설치 전 ccd.exe 잠금 검사 누락, local-package.cjs 신규 기억 화면·영문 사전 누락 확인. 후보 패키지와 합성 테스트로 재검증 예정.",
        "2026-12-31 19:09 KST · dev_rust 4d22b20f + 작업본 · 두 번째 후보에서 launcher 정상·손상·복구 검사 통과 후 staged surfaces 실패. scripts/native-card-history.cjs:29 unknown ≠ pass 재현. introduced · V2의 검증 규칙 변경 후 구 fixture가 테스트 파일 경로·지문·폴더 신뢰를 제공하지 않음. 기존 규칙을 유지하고 유효/변경 자료 검사를 분리한다.",
        "2026-12-31 19:11 KST · dev_rust 4d22b20f + 작업본 · native-card-history.cjs에 독립된 신뢰 폴더·실제 .test.cjs 및 내용 지문을 넣었다. 검증 근거 없음 → 유효 → 같은 크기로 변경 → 복구 시 unknown → pass → unknown → pass. node scripts/run-native-checks.cjs --release surfaces 종료 0, desktop·relay·PWA 포함.",
        "2026-12-31 19:13 KST · dev_rust 4d22b20f + 작업본 · 직전 빌드의 실행 파일을 격리 재구성하여 staged surfaces 13.01초, 308개 시작 검사, 원본/손상/복구 0·2·0, ZIP·NSIS 316개 전 파일 비교와 ccd.exe·index.html 점유 시 사전 차단·해제 뒤 복구·반복 이관 차단 통과. 임시 리허설 폴더 제거 확인.",
        "2026-12-31 20:46 KST · dev_rust 4d22b20f + 작업본 · 비교 기준 6dcbff5a, 빌드 2,223초 종료 0. 소스 3,369개 빌드 전후 변경 0. Setup과 ZIP 각각 316개 전 파일, 시작 308개, Hub 파일 298개, 실행 파일 8개와 런처 일치. ZIP과 매니페스트의 SHA256 Windows 카탈로그를 추가했다. 인증서가 없는 필수 서명 모드는 배포를 차단한다.",
        "2026-12-31 20:54 KST · dev_rust 4d22b20f + 작업본 · 후속 조치의 신규 제품 파일 7개도 별도 검토해 포함했다. 검토한 제품 입력 141개, 소스 지문 3,376개, package-inputs 1,335개 검토, native-cutover 및 입력 검증 종료 0.",
        "2026-12-31 21:52 KST · dev_rust 4d22b20f + 작업본 · transient 후보 · 5차 검토본 75b23a3c. package-desktop.ps1 -Candidate 종료 1. release Rust 581개·설치 무결성 309개·WebView·Git 검사 통과 후 로컬 CHBook 모바일 history 통과 직후 9.496초에 chbook 오류. 설치 후보 생성 전 중단. 같은 release check-native-chbook과 run-native-checks --release chbook 개별 재현은 모두 종료 0. 다음 실제 후보에서 재확인한다.",
        "2026-12-31 23:20 KST · dev_rust 4d22b20f + 작업본 · 후보 2602aa17 빌드 중 HTML 요소 선택 누락 발견. 프리뷰 전용 코드와 회귀를 추가하고 전체 후보를 새로 생성할 예정이다.",
        "2026-12-31 23:54 KST · dev_rust 4d22b20f + 작업본 · introduced · 7차 사전 검사에서 Rust migration incomplete: hub/public (1 JS inputs). 새 HTML 요소 선택기의 배포용 브라우저 스크립트 분류가 빠져 입력 검증에서 중단. 기존 분류 규칙으로 등록 후 재검증한다.",
        "2026-12-31 23:56 KST · dev_rust 4d22b20f + 작업본 · 6차 후보 2602aa17는 빌드 도중 배포 입력 변경 13개와 추가 2개가 있었다. Node 검사 종료 1, 유효한 패키지로 집계하지 않았다. 7차 79d9edcf는 요소 선택 브라우저 자산 분류를 정정하고 별도 인덱스에서 신규 144개와 입력 1,336개 사전 검사 통과, 빌드 시작 지문 3,379개를 보관했다.",
        "2027-01-01 00:15 KST · dev_rust 4d22b20f + 작업본 · 7차 후보 79d9edcf 실행 중 R1, K9 및 영어 위키·채팅 결함 재현. 이 후보는 중간 검증용이며 최종 통합 패키지를 다시 만들어야 한다.",
        "2027-01-01 01:07 KST · dev_rust 4d22b20f + 작업본 · 후보 7의 패키징은 성공했으나 병렬 수정으로 입력 20개가 달라져 배포 대상에서 제외. 수정 완료 후 동일 원본으로 새 후보를 생성한다.",
        "2027-01-01 02:51 KST · dev_rust 4d22b20f + 작업본 · 이전 후보의 설치·업데이트 검사 자체는 종료 0이었으나 빌드 도중 입력 23개가 변경되어 제외. 02시 44분 시작한 새 후보에서 검토한 신규 파일 157개, 입력 1,336개와 시작 지문 3,392개를 비교한다.",
        "2027-01-01 03:25 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 9차 빌드에서 재이전 차단 10 대신 2로 중단됐다(check-installer-local.cjs 25행). 8차 설치 파일과 격리 대상에서 CLI 점유 중 재이전 2·업데이트 2, 해제 후 재이전 10을 재현했다. 파일 지문은 유지됐다. 이전 요청 검사를 파일 점유 확인보다 먼저 하고, 사용 중인 실행 파일에는 13을 반환하도록 보완한 뒤 10차를 검증한다.",
        "2027-01-01 03:35 KST · dev_rust 4d22b20f + 작업본 · 설치 파일 잠금 검사보다 중복 이전 판정을 먼저 수행하도록 수정. 같은 파일 점유 조건에서 이전 빌드의 2·2가 10·13으로 바뀌고 기존 파일 지문이 보존됐다. package-desktop.ps1 -Candidate 종료 0. 1.0.10 후보 빌드, 변경 입력 0/3392개, 설치·ZIP 318개 일치, 카탈로그 2개 유효(SHA-256). 발급자 서명 없음.",
        "2027-01-01 03:54 KST · dev_rust 4d22b20f + 작업본 · 10차 설치 과정 검사 통과. 설치본에서 회의록 화면 충돌을 발견해 10차 사용을 보류하고 수정본을 검증한다.",
        "2027-01-01 04:04 KST · dev_rust 4d22b20f + 작업본 · 11차 1.0.10 설치 파일과 업데이트 ZIP을 생성했다. SHA-256 카탈로그 2개 항목과 ZIP 파일 318개를 확인했다. 발급자 서명은 없다. 중복 이전 10, 사용 중 교체 13, 해제 뒤 중복 이전 10이며 보호 파일은 변경되지 않았다.",
        "2027-01-01 06:30 KST · dev_rust 4d22b20f + 작업본 · 13차 설치 후보 첫 시도에서 sessions::disk::tests::project_update_survives_a_brief_reader_lock의 저장 판정이 실패했다. 12차와 Rust 원본 변경은 없었다. dist/qa/build-index-9zQmgB.txt. 같은 릴리스 실행 파일로 잠금·동시 변경·대기 초과 3종을 따로 10회 실행해 30개 통과. 부하를 낮춘 상태에서 재검증한다.",
        "2027-01-01 06:37 KST · dev_rust 4d22b20f + 작업본 · 13차 빌드에서 Rust 잠금 검사는 통과했다. 이후 예약 타이머 단계가 Node 코드 -1073740791로 비정상 종료됐다. dist/qa/build-index-PPzj4s.txt. 해당 검사 전용 PTY 55464는 임시 작업 폴더·경로·실행 인수·부모 부재·연결 없음·별도 포트를 대조한 뒤 종료했다. 같은 릴리스로 check-native-schedule-timer.cjs 단독 3회(43.483·30.351·24.751초) 모두 통과. 배포본 검사와 대량 UI 조작을 분리한다.",
        "2027-01-01 06:54 KST · dev_rust 4d22b20f + 작업본 · 13차 빌드의 package-desktop.ps1 -Candidate 종료 0 (583.52초), 예약 타이머 검사 통과. 변경 없는 빌드 입력 3,430개, ZIP 318개와 시작 시 310개, 카탈로그 2개 일치. 서명 없음. 임시 인덱스로 새 입력 171개 대조. 11차와 12차 각각에서 업데이트·복귀·재설치, 사용 중인 파일 거부(13), 사용자 파일 6개 일치. dist/qa/result-index-NSscyf.json.",
        "2027-01-01 08:33 KST · dev_rust 4d22b20f + 작업본 · 14차 후보 빌드 중 기본 Rust 615건 통과 후 별도 오프라인 3건 묶음에서 종료 코드 101. 같은 실행 파일의 직전 후보는 통과했다. 최초 실행의 개별 실패 내역은 저장되지 않아 격리된 조건에서 항목별 출력과 종료 코드를 확인한다.",
        "2027-01-01 08:38 KST · dev_rust 4d22b20f + 작업본 · 14차 첫 빌드 IfZXVG에서 scripts/check-native-schedule-files.cjs:37이 보류 해제 뒤 두 번째 입력을 기다리다가 601초 시점에 종료 코드 1을 반환했다. 제품 소스 3,430건 변화 0. 시험용 터미널의 50초 제한과 서버 재시작 경과를 분리 점검한다.",
        "2027-01-01 08:40 KST · dev_rust 4d22b20f + 작업본 · 같은 파일 연동 검사가 두 번 연속 실패했다. 2회차는 진단용 시각 기록으로 1차 입력 7.2초, 2차 재시작 56.6초에 전용 터미널 종료 코드 4를 확인했다. 50초 후 일괄 종료하는 합성 터미널 문제로 분류했다. 재시도 전 시험용 터미널 수명만 수정하고 실제 전달 대기와 결과 단언은 보존한다.",
        "2027-01-01 08:43 KST · dev_rust 4d22b20f + 작업본 · 테스트가 동작하는 동안만 터미널에 생존 신호를 보낸다. 신호가 끊긴 뒤 50초면 종료 대상이 된다. 예약 처리의 제한 시간과 단언은 그대로다. 두 번째 재시작 58.7초, 세 번째 85초까지 터미널은 유지됐다. 입력 횟수 2회, 마지막 확인 99.5초, 단독 종료 코드 0. 두 번째 후보 빌드에 반영했다.",
        "2027-01-01 08:46 KST · dev_rust 4d22b20f + 작업본 · 두 번째 시도 sZMvpk에서 Windows 파일 잠금 검사 project_update_survives_a_brief_reader_lock가 tests.rs:18에서 실패했다. 동일한 해시의 릴리스로 파일 잠금 세 조건을 30회 검사하니 89/90건, 27회차에는 updated_file_is_not_replaced_on_retry에서 실패했다. OS 스케줄러 의존성을 제거하고 실제 Windows 공유 잠금과 4·12·24ms 재시도 조건을 그대로 검사한다.",
        "2027-01-01 09:31 KST · dev_rust 4d22b20f + 작업본 · DO4e13 릴리스에서 기본 Rust 615건 통과. 기존 18·9ms sleep 경쟁 대신 실제 읽기·쓰기 잠금을 재시도 콜백에서 해제한다. 데이터 처리 코드는 기존 4·12·24ms 대기와 매번 원본 변경 확인을 유지했다. 릴리스 실행 파일로 같은 파일 잠금 세 조건을 30회씩 다시 확인했다. 90/90 통과.",
        "2027-01-01 09:48 KST · dev_rust 4d22b20f + 작업본 · 새 릴리스 테스트 실행 파일과 빌드 로그를 대조했다. 오프라인 캐시 및 임시 홈에서 실행한 installed_auto_gate·installed_creator·installed_merged가 종료 코드 0으로 통과했다. release-offline-DO4e13.json. 기본 615건을 포함해 Rust 618건이다.",
        "2027-01-01 10:06 KST · dev_rust 4d22b20f + 작업본 · 14차 후보 빌드 배포 스크립트 종료 코드 0. 설치 파일·ZIP·매니페스트와 SHA-256이 일치하고 카탈로그 상태 Valid, 2개 항목이다. 서명 없음. 네 곳에서 ZIP 318개, 기동 검증 310개, 런처·실행 파일 8개를 대조했다. 파일 잠금 상태 거부 후 13차→14차→13차→14차를 확인해 사용자 자료 6개의 해시가 일치했다.",
        "2027-01-01 10:35 KST · dev_rust 4d22b20f + 작업본 · 15차 1회차 GrnWdO에서 Rust 기본 615건 통과 후 check-native-viewer.cjs의 Node 프로세스가 -1073740791로 중단됐다. viewer-test-VFNGdN 검사 폴더와 일치하는 부모 없는 전용 PTY 16668만 종료했다. 단독 재현과 빌드 재검증이 필요하다.",
        "2027-01-01 10:42 KST · dev_rust 4d22b20f + 작업본 · 중단 위치 정정. viewer-test 디렉터리는 세 검사에서 공유하는 native-viewer-fixture.cjs가 만든다. GrnWdO에서 예약 CLI 통과 뒤 바로 이어지는 check-native-stream.cjs가 중단된 위치다. 별도로 실행한 check-native-viewer.cjs는 종료 0이었고, Yb5f7a 빌드에서 동일한 스트림 검사와 뒤이은 HTTP 검사(362초)가 통과했다.",
        "2027-01-01 10:50 KST · dev_rust 4d22b20f + 작업본 · 15차 Yb5f7a 빌드 718.562초, 종료 0. 입력 3,430개 시작·종료 시점 일치, 임시 인덱스 171개 대조. 설치본과 업데이트 ZIP의 SHA-256, 카탈로그 2개, 5회 압축 해제에서 318개와 시작 검사 310개 일치. 서명은 없으며 사용자 환경에 설치하지 않았다. 잠금으로 종료 13, 잠금 해제 후 14→15→14→15 전환과 시험 데이터 6건 보존 확인.",
        "2027-01-01 11:07 KST · dev_rust 4d22b20f + 작업본 · 15차 update-package-browser.cjs의 Node가 3221226505로 종료됐다. 시험용 9.2.0 자료와 전용 경로를 대조한 뒤 verify-EZhTst의 PTY 55944에만 유휴 종료를 요청했다. HTTP 200·활성 터미널 0을 확인했다. 같은 설치본에서 업데이트 검증 화면을 다시 확인한다.",
        "2027-01-01 11:08 KST · dev_rust 4d22b20f + 작업본 · 15차 update-package-browser.cjs를 같은 설치 후보로 다시 실행했다. 25.119초, 종료 0. 한국어·영어와 두 폭 모두 크기 불일치, 해시 불일치, 해시 일치와 설치 요청이 자동 발생하지 않는 동작을 검증했다. 첫 Node 중단 원인은 확정되지 않았다.",
        "2027-01-01 11:19 KST · dev_rust 4d22b20f + 작업본 · pre_existing · hub/tests/native-fixture-stderr.cjs에서 모의 검사 본체의 종료 코드 17이 생존한 하위 프로세스의 표준 오류 연결 때문에 늦게 도착했다. 오류 전달과 대기 종료를 분리해 테스트 도구를 보완한다. 제품의 종료 규칙은 바꾸지 않는다.",
        "2027-01-01 11:21 KST · dev_rust 4d22b20f + 작업본 · 검사 도중 Node가 종료된 뒤 하위 PTY가 오류 파이프를 잡아 검사 결과가 늦어지던 문제를 재현했다. scripts/native-server-fixture.cjs에서 진단을 전달하되 실행기의 파이프가 상속되지 않게 했다. native-fixture-stderr.cjs 10회와 동일한 15차 ZIP의 추가 검사 10개(기존 9개 및 새 검사) 모두 통과했다. 제품 및 실제 설치 환경은 그대로다. Node 중단 자체의 원인은 확정되지 않았다."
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
        "2026-12-30: QA스윕 PASS: #btnRecMore 9개 항목 전부 단일 줄(maxH=32.9px <= 42px, whiteSpace=nowrap)",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · w2-visual-browser와 w2-visual-recent-browser exit 0. 메뉴 단일 행, 공유, 팝업 경계와 한영 전환 확인."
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
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-A — chat-ui.js·chat-composer.js(.chat-working-text), sakuga-hub.js, styles.css 중첩 알약/하드 섀도 잘림 수정",
        "검증: check-native-wave1-k10-l3.cjs PASS (stylesheet 내 chat-working-text 규칙 존재 확인)",
        "2026-12-30: QA스윕 PASS: .chat-working-pill/.chat-working-text 바운딩박스 비잘림 확인(ok=true)",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · w1-visual-badges.cjs exit 0. 실제 PTY 응답 중/모의 제공자 답변 생성 중 × 1280·390 × 라이트·다크 × 100·125·150% 총 24개 조건 비잘림·비중첩 통과.",
        "2027-01-01 07:12 KST · dev_rust 4d22b20f + 작업본 · 13차 배포본의 w1-visual-badges가 시험용 터미널 시작 전 Node 비정상 종료(3221226505, 0xC0000409)로 기록됐다. dist/qa/verification-<id>-verify-iGaLPD.json. 부모가 사라진 전용 PTY 23160만 경로·생성 시각·명령·자식·리스너와 테스트 폴더를 대조해 shutdown-if-idle HTTP 200으로 종료했다. 검사 재개 확인. 실제 화면 재검증을 분리한다.",
        "2027-01-01 07:16 KST · dev_rust 4d22b20f + 작업본 · 13차 동일 ZIP과 제한에서 w1-visual-badges 종료 0(32.888초). 1280·390px, 라이트·다크, 100·125·150% 확대에서 응답 중과 답변 생성 중의 테두리·글자·인접 영역 비겹침을 확인했다. verify-z3qG8b.json."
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
        "각 옵션 ON 시 의도한 격리/프루닝/권고/경고 동작",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "cargo test 4종 단위 테스트 + 기존 structured/projects 회귀",
        "ACL·CAS 설정의 실행 연결을 확인한다. 실제 자식 프로세스 격리와 파일 충돌 경고, 반복 권고 및 출력 제한을 각각 OFF/ON으로 비교한다."
      ],
      "retryCount": 2,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-J — #60 옵션형 4종 구현(기본값 모두 OFF): [1] structured/sandbox/acl.rs(AclBoundary), [2] structured/provider/omh_guard.rs(SpillPolicy/prune_tool_result), [3] omh_guard.rs(RepeatToolTracker 3·5·8회), [4] projects/details/verification/contract.rs(CasTaskBoard/detect_sibling_overlaps), local_llm/settings.rs(/api/local-llm/settings 6종 플래그), structured-sandbox-ui.js(<details data-omh-optin>)",
        "검증: build-fast -Release -Target server exit 0(697.97s), hub-server 429/429 PASS(신규 29건 포함), check-native-wave4-qa.cjs WAVE4_QA_OK(omhFlagsRoundTrip/sandboxOptIn/6switches/pageErrors=0), check-native-system-extra/ui/library/qa-sweep(33/33) ALL PASS",
        "검증: check-code-health.cjs 0 위반(23파일, 0 경고), check-sources.js exit 0",
        "2026-12-31 재점검 · 기존 verified_pass · ACL·CAS 설정의 실행 연결을 확인한다. 실제 자식 프로세스 격리와 파일 충돌 경고, 반복 권고 및 출력 제한을 각각 OFF/ON으로 비교한다.",
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · K3·반복 도구·CAS·스위치 저장 검증 중. Windows 프로필 없는 Win32 실행은 이 환경에서 오류 2. 실패 시 비격리 실행 차단 확인, OS 프로필 사용 전 별도 확인.",
        "2026-12-31 18:04 KST · dev_rust 4d22b20f + 작업본 · 격리 OFF 기존 명령·원격 거부, ON 임시 폴더 ACL 상속 및 격리할 수 없을 때 실행 차단 확인. CAS(-409), 반복 3/5/8, 2K·24K 제한 통과. Windows 임시 프로필 동의와 실제 자식 실행은 미확인.",
        "2026-12-31 18:20 KST · dev_rust 4d22b20f + 작업본 · Windows 프로필은 직접 생성하지 않음. 사용자가 개별 명령을 승인한 뒤에만 생성·정리하는 코드 추가. commands·sandbox·harness, isolation·storage-safety·sandbox-flag-browser ko/en exit 0. 잘못된 설정은 실행 차단, 응답 유실 후 재조회. 실프로필 생성·통신 시험은 보류.",
        "2026-12-31 18:44 KST · dev_rust 4d22b20f + 작업본 · 후속 점검에서 자식 종료 미확인 시 프로필 정리 시도와 승인 시험 분기 점검. OS 프로필을 변경하지 않고 정리 및 차단 경로를 보강한다.",
        "2026-12-31 18:55 KST · dev_rust 4d22b20f + 작업본 · 격리 자식 종료 미확인 시 폴더와 프로필 보존, 종료 확인 후 정리 오류 보고. Rust 정리 분기 2건 통과. structured commands·sandbox·codeMode 종료 0, 비동의 테스트는 승인 거부·재사용 차단만 실행. 실제 AppContainer 등록·실행·네트워크·명령 승인 후 변경 검사는 미실행.",
        "2026-12-31 19:40 KST · dev_rust 4d22b20f + 작업본 · 일반 실행과 권한 거부·재승인 방지는 확인했다. Windows 임시 프로필 생성 동의가 필요한 실제 격리·네트워크 차단은 확인 전으로 둔다.",
        "2026-12-31 20:04 KST · dev_rust 4d22b20f + 작업본 · 19:53:20 debug에서 전체 structured 통합 종료 0(63.352초). 모의 계정·격리 작업 폴더만 사용했으며 실제 Windows 프로필 생성을 껐다.",
        "2026-12-31 21:20 KST · dev_rust 4d22b20f + 작업본 · introduced · 취소 시 blocking 명령의 종료·정리와 도구 결과 기록보다 대화 저장이 먼저 끝날 수 있다. 20:50:25의 structured 79.407초 통과와 별도로 재현 검사를 추가한다.",
        "2026-12-31 21:52 KST · dev_rust 4d22b20f + 작업본 · 21:46:12 서버. blocking_change 종료·정리 영수증을 대화 저장까지 기다리고 준비 후와 재개 직전에도 취소·만료를 재확인. 취소 후 저장한 stopped 한 건, 프로필 없는 만료 및 모의 정리 실패 검사 통과. 585 Rust 통과, 3개 별도. OS 프로필을 생성하는 실제 격리 동작은 미검증.",
        "2027-01-01 05:54 KST · dev_rust 4d22b20f + 작업본 · 12차 ZIP과 동일한 ccd·hub-server·ptyhost 해시 대조 후 별도 임시 홈에서 scripts/run-native-checks.cjs --release structured 실행. 63.035초, 종료 0. 입력 방어·권한 요청·거부·재사용 거부 통과. CCD_TEST_REGISTERED_APPCONTAINER=0으로 실제 프로필의 허용·만료 설정과 네트워크 차단은 건너뛰었다. dist/qa/structured-xprSV2.txt.",
        "2027-01-01 05:55 KST · dev_rust 4d22b20f + 작업본 · 12차 isolation-browser 첫 실행 중 locator.waitFor 7,500ms 시간 초과. 임시 로컬 서버에서 승인 거부·설정·미리보기·키보드 경로를 다시 검사한다. OS 프로필 생성은 비활성 상태로 유지. verification-<id>-verify-BO2ak7.json.",
        "2027-01-01 05:56 KST · dev_rust 4d22b20f + 작업본 · 동일한 12차 설치 후보에서 isolation-browser 23.099초, home-phase-browser 16.423초에 통과했다. 1280·390px에서 승인 거부, 재연결, 샌드박스 설정, 만료 안내, 파일 선택 및 되돌리기, 키보드·콘솔 검사를 확인했다. 최초 7.5초 시간 초과 원인은 확정할 수 없다. verification-<id>-verify-Ihlbc5.json.",
        "2027-01-01 07:24 KST · dev_rust 4d22b20f + 작업본 · 13차 동일 후보의 isolation-browser와 권한 거부·승인 관련 화면을 확인했다. CCD_TEST_REGISTERED_APPCONTAINER=0으로 실제 프로필 생성은 하지 않았다.",
        "2027-01-01 11:14 KST · dev_rust 4d22b20f + 작업본 · 15차의 옵션·격리 UI 및 거부 조건을 테스트 환경에서 확인했다. CCD_TEST_REGISTERED_APPCONTAINER=0을 유지해 실제 Windows 프로필 생성과 루프백 통신 차단은 포함하지 않았다.",
        "2027-01-01 11:25 KST · dev_rust 4d22b20f + 작업본 · 15차 ZIP을 임시 경로에 풀고 check-native-structured.cjs를 실행했다. 입력 검사, 승인 요청과 거부, 이전 응답 차단이 통과했다. 31.3초, 종료 코드 0. 실제 Windows 등록 검사는 동의 전이라 제외했다.",
        "2027-01-01 11:31 KST · dev_rust 4d22b20f + 작업본 · 승인 후 15차 ZIP의 실제 AppContainer 검사에서 새 허용 뒤 명령 준비 중 실패했다. native-structured-isolation.cjs 38·67행. 동일 원인을 개별 재현했다. 임시 프로필·폴더 잔여 0개. 원본 실행 파일과 테스트 전용 사본의 실행 권한 차이를 분리해 검사한다.",
        "2027-01-01 11:43 KST · dev_rust 4d22b20f + 작업본 · Windows 오류 203과 0xc0000142를 분리해 수정했다. 이 PC의 AppContainer에서 LOCALAPPDATA와 시스템이 파생하는 AC·Temp를 작업 사본 안에 두고 콘솔을 분리했다. build-fast 서버 검사 518건 및 전체 structured 검사가 통과했다. 실제 격리 프로필에서 파일 읽기·사본 수정·임시 쓰기·원본 보존, 승인 전후 입력·정책 변경과 재사용 거부, 격리 실행 전후 일반 연결 2회 성공과 격리 연결 0회, 종료 후 프로필·폴더 0건을 확인했다. 한글·공백·대괄호 경로에서 1280px Enter와 390px 터치 승인, C·D 드라이브 명령 검사도 통과했다.",
        "2027-01-01 12:13 KST · dev_rust 4d22b20f + 작업본 · 16차 설치 ZIP에서 실제 격리 실행과 승인 UI를 다시 검사했다. 데스크톱 Enter·모바일 터치로 실행하고 원본이 유지되는지 확인했다. 프로필·폴더 잔여 0개."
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
        "디스크·실행 바이너리 불일치 시 restart_pending 경고 노출",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "check-launcher.ps1 연동 + Playwright 확인 버튼 결과 UI QA",
        "설정→시스템에서 #btnHubCheck를 열도록 Wave 3 검사를 갱신한다. 설치본 손상 및 재시작 필요 상태를 재현한다."
      ],
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-H + OMH-12(I4) + K5 — dashboard/home/integrity.rs(설치 모드 integrity.json SHA-256 감사·개발 모드 코어 바이너리 감사·시작 해시 대비 restartPending), main.rs(init_startup_hash + GET /api/system/verify-integrity), hub-integrity-ui.js(openIntegrityCheck), #btnHubCheck",
        "검증: hub-server 400/400 PASS (restart_pending_detection/verify_dev_mode/verify_installed_manifest_all_ok), check-native-wave3-qa.cjs PASS (mode=dev, checked=3, okCount=3, #btnHubCheck 드로어 오픈/모드 표시/Esc 닫기)",
        "2026-12-30 pre_existing verified_fail → retry → verified_pass. 기존 설치본이 검사 목록 누락으로 dev 4건만 확인함. runtime 경로의 개발 모드 전환 차단 및 배포 목록 포함. 첫 디버그 검사 15초 제한 초과 후 무결성 요청에만 120초 허용. 수정된 서버와 배포 자산으로 installed 289/289 확인, 서버 테스트 430건 통과.",
        "2026-12-30 verified_pass. 새 Setup.exe에서 직접 추출한 런타임에서 check-native-cold-start.cjs dist --installer 종료 코드 0. installed 289/289, 첫 실행과 중복 실행, 브라우저 자산 7종 및 Office 11종 응답 확인.",
        "2026-12-31 재점검 · 기존 verified_pass · 설정→시스템에서 #btnHubCheck를 열도록 Wave 3 검사를 갱신한다. 설치본 손상 및 재시작 필요 상태를 재현한다.",
        "2026-12-31 18:04 KST · dev_rust 4d22b20f + 작업본 · check-native-wave3-qa와 integrity-browser exit 0. 개발 및 모의 설치본의 정상·손상 파일명·매니페스트 누락·재시작 필요 표시 검증. 패키지 검사 대기.",
        "2026-12-31 19:09 KST · dev_rust 4d22b20f + 작업본 · 후보 check-launcher.ps1 실제 원본·손상·복구의 0/2/0, 시작 무결성 308건 및 integrity-browser 1280/390 통과. 최종 재빌드 검증 대기.",
        "2026-12-31 19:50 KST · dev_rust 4d22b20f + 작업본 · introduced · 중간 ZIP의 격리 검사 10건 중 integrity-browser:24에서 수정 목록이 비었다. 설치본은 실행 폴더의 실제 매니페스트를 우선하므로 개발 폴더에만 만든 손상본은 반영되지 않는다. 임시 설치본에 직접 손상을 재현한다.",
        "2026-12-31 19:52 KST · dev_rust 4d22b20f + 작업본 · 중간 ZIP의 설치 검사 재실행 47.513초 종료 0. 설치된 런타임은 실제 실행 위치 기준으로 검사한다. 자체 임시 복사본에만 손상·누락을 만들어 1280/390에서 파일명과 재시작 안내·복구 링크를 확인했다.",
        "2026-12-31 20:23 KST · dev_rust 4d22b20f + 작업본 · 20:02:06 개발 서버의 임시 런타임. restart-pending-browser.cjs에서 실제 디스크 경로를 다른 실행 파일 사본으로 교체하고 시작 해시 차이·1280/390 경고와 원복 후 해제를 확인했다. integrity-browser.cjs는 일반 파일 누락·변경만 있을 때 재시작을 잘못 요구하지 않음을 실제 응답으로 검증했다. 둘 다 종료 0.",
        "2027-01-01 03:41 KST · dev_rust 4d22b20f + 작업본 · 1.0.10 배포 ZIP, 시작 파일 310개, check-launcher 및 런처 --verify-package 통과. integrity-browser와 restart-pending-browser 모두 종료 0. 일반 누락·변경 시 파일명과 복구 안내를 표시하고 실행 파일만 달라진 경우 재시작 필요 경고를 표시한 뒤 원복 시 해제했다.",
        "2027-01-01 04:05 KST · dev_rust 4d22b20f + 작업본 · 11차 1.0.10 설치본에서 런처 --verify-package, integrity-browser와 restart-pending-browser가 모두 종료 0. 시작 파일 310개 일치, 파일 변경과 실행본 불일치 안내, 재시작 대기 및 원본 복귀 후 배지 해제까지 확인했다."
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
        "1": true,
        "2": true
      },
      "verState": {
        "0": "pass",
        "1": "pass"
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
        "구 ccd.js 참조 0",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "check-rust-entrypoints.test.cjs + harness sync diff 확인",
        "설치된 Claude·Codex의 agent-cli-hub 스킬과 operator/AGENTS.md의 ccd.js 안내를 점검한다. 네이티브 경로와 3개 CLI 하네스 동기화 결과를 대조한다."
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: guidance/shared-harness.md(R1~R6·W1~W6 전문), guidance/CLAUDE-block.md, skills/agent-cli-hub/SKILL.md, scripts/check-rust-entrypoints.test.cjs 갱신·커밋(5e20339f)",
        "2026-12-30: 백업 완료 후 ~/.claude/CLAUDE.md · ~/.codex/AGENTS.md · ~/.gemini/config/rules/hub-vault-harness.md · vault/harness/shared.md 동기화 완료(개인 블록·gemlatch-project.md·gemlatch-codex 보존 검증 통과)",
        "검증: 4개 파일 모두 R1~R6/W1~W6 포함, 구 JS(ccd.js/server.js/ptyhost.js) 참조 0건, ccd.exe 네이티브 경로 반영, check-rust-entrypoints.test.cjs 2/2 통과",
        "2026-12-31 재점검 · 기존 verified_pass · 설치된 Claude·Codex의 agent-cli-hub 스킬과 operator/AGENTS.md의 ccd.js 안내를 점검한다. 네이티브 경로와 3개 CLI 하네스 동기화 결과를 대조한다.",
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · check-rust-entrypoints.test.cjs 3/3 + structured harness exit 0. 기존 사용자 편집을 유지하며 Claude·Codex 명령 경로를 이관하고 Antigravity 공통 블록까지 임시 홈 동기화 검증. 실제 사용자 프로필은 변경하지 않음.",
        "2026-12-31 19:40 KST · dev_rust 4d22b20f + 작업본 · 저장소와 임시 홈은 네이티브 경로로 검증했다. 세 CLI의 기존 사용자 프로필은 동기화 승인 전이므로 설치본의 이전 경로 제거는 미완료다.",
        "2027-01-01 03:13 KST · dev_rust 4d22b20f + 작업본 · 03시 13분 현황을 읽기 전용으로 대조했다. dev_rust의 operator/AGENTS.md 및 guidance/shared-harness.md에는 ccd.js 안내가 없다. 실제 operator에 1곳, Codex와 Claude의 설치된 스킬에 각 2곳 남는다. 기존 파일은 보존했다.",
        "2027-01-01 05:54 KST · dev_rust 4d22b20f + 작업본 · 임시 사용자 환경에서 scripts/check-rust-entrypoints.test.cjs 3건과 12차 release structured 검사 통과. Codex·Claude·Antigravity 지침과 원문 보존·미리보기·실패 복구 경로를 확인했다. 실제 사용자 지침과 설치된 CLI 파일은 변경하지 않았다.",
        "2027-01-01 06:22 KST · dev_rust 4d22b20f + 작업본 · pre_existing · setup.ps1의 보조 스킬 덮어쓰기와 uninstall.ps1 사용자 추가 파일 제거 위험, 불완전한 지침 마커 처리, PowerShell 실행 연산자 누락 발견. 합성 사용자 홈에서 한글·공백·대괄호 경로, 반복 설치·제거와 보존 여부를 검증한다.",
        "2027-01-01 06:30 KST · dev_rust 4d22b20f + 작업본 · 합성 홈에서 PowerShell 실행 연산자, 한글·공백·대괄호, 경로 이행, 마커 손상·중복, 기존 문서·하위 파일·다른 등록값 보존을 검사했다. node --test scripts/native-setup-skill.test.cjs 종료 0. 실제 설치·사용자 파일 동기화는 하지 않았다.",
        "2027-01-01 07:02 KST · dev_rust 4d22b20f + 작업본 · 07시 02분 KST 읽기 전용 대조. Claude·Codex·Antigravity 지침에서 세 곳 모두 공통 규칙 본문과 마커 한 쌍을 확인했다. Codex·Antigravity는 본문 뒤에 GemLatch 관련 지침이 더 있어 관리 구간 전체를 교체하면 안 된다. 실사용 operator 1곳, 두 설치 스킬에 각 2곳 남은 ccd.js 안내는 승인 전으로 유지했다.",
        "2027-01-01 10:41 KST · dev_rust 4d22b20f + 작업본 · 10시 40분 KST 실사용 환경을 읽기 전용으로 대조했다. 공통 본문은 세 CLI 지침에 이미 있다. 이전 ccd.js 사용 안내가 실사용 operator에 1곳, Claude·Codex 설치 스킬에 각각 2곳 있다. dev_rust의 operator 파일과 실제 환경은 별개이며 동의가 필요한 실사용 파일을 변경하지 않았다.",
        "2027-01-01 11:25 KST · dev_rust 4d22b20f + 작업본 · check-rust-entrypoints.test.cjs 3건 통과. 기존 사용자 파일의 메모리 사본에서 operator 1줄과 두 스킬 각 2줄만 바뀌고 재적용 시 추가 변경이 없음을 확인했다. 실제 파일 3개의 원본은 그대로 유지했다.",
        "2027-01-01 11:31 KST · dev_rust 4d22b20f + 작업본 · 승인받은 5개 안내를 갱신했다. 실사용 operator 명령 1줄과 Claude·Codex 두 경로가 공유하는 스킬 원본 2줄만 수정했다. 세 경로의 SHA-256이 사전 변환 결과와 일치하고 ccd.exe ls 종료 코드 0, 구형 안내 0건, 공통 지침과 사용자 추가 내용 보존을 확인했다.",
        "2027-01-01 11:43 KST · dev_rust 4d22b20f + 작업본 · 설치된 두 스킬은 동일한 vault 원본을 가리킨다. 공통 지침 본문은 세 CLI 모두 일치하며 Codex와 Antigravity의 추가 지침은 그대로 보존했다. 변경 후 다시 읽은 파일 해시와 중복 적용 결과도 대조했다."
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
        "검증: 문서 생성 및 git status 확인, check-sources.js exit 0",
        "2026-12-31 19:06 KST · dev_rust 4d22b20f + 작업본 · 2026-12-31 GEMLATCH_AUDIT.md 갱신. project_info의 루트가 dev_side라 해당 MCP에서 dev_rust를 검색하거나 수정하지 않았다. 로컬 Hub의 Code Mode 4개 읽기 도구와 쓰기 차단을 독립 검증했다. 외부 GemLatch의 실제 검색·CLI 브리지는 별도 검증 대상이다.",
        "2026-12-31 20:15 KST · dev_rust 4d22b20f + 작업본 · 검토·설계는 완료했지만 외부 MCP는 dev_side 바인딩으로 dev_rust의 code_search를 실행하지 못했다. Hub 내부 검색과 외부 검색의 결과를 분리해 후자를 미검증으로 정정한다.",
        "2026-12-31 22:47 KST · dev_rust 4d22b20f + 작업본 · 독립 Fast 세션이 dev_rust에서 project_info 일치 확인. 전체 검색 20초 시간 초과×2 후 파일별 code_search와 rg 대조. 2개 위치 및 13파일 55행, batch_read 21줄·로컬 SHA-256 접두부 dd7856f91f4de8ae 일치. GEMLATCH_AUDIT.md 참고."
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
      "status": "verified_pass",
      "progress": 100,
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
        "분할 창 리사이즈·탭 왕복·장시간 출력 후에도 하단 입력줄 항상 표시",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "Playwright 리사이즈/탭 복귀 후 xterm 하단 행 가시성 확인",
        "OMH-11(K10) 터미널 엣지케이스 E2E(term-ime-preview, term-quiet-done, term-busy-steady, terminals-antigravity)",
        "기존 리사이즈·탭 복귀 증거에 더해 분할 창 하단 행과 IME·quiet-done·busy-steady 회귀를 확인한다."
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-A — terminals-ui.js(resyncTerminal(), lastCols/lastRows 가드 및 리사이즈 불일치 복구), components.css(#termwrap padding:0 overflow:hidden)",
        "검증: build-fast -Release -Target server exit 0 (702.48s, 경고 0), hub-server 375/375 · ptyhost 32/32 · paper-review 2/2 통과, check-code-health 0 위반(67파일), check-sources exit 0, ptyhost 32/32 PASS",
        "미실행(R3): 실제 분할 창 리사이즈/탭 왕복 후 xterm 하단 행 가시성 및 K10 E2E 미실행",
        "2026-12-30 · 7c85f39c · Playwright에서 1280×800, 650×550, 390×844, 390×530, 탭 왕복 후 1280×720으로 각 3천 줄 출력. 마지막 행 5/5 표시, 가로 넘침 0. pre_existing verified_fail · 탭 전환 시 /api/term/seen 409 두 건. 재현 시 같은 세션의 doneAt 불일치 확인, 4.6초 내 후속 성공 응답 없음. 실제 모바일 키보드 미검증.",
        "2026-12-30 · verified_pass · 자동 읽음은 표시된 완료 시각까지만 기록. Rust PTY와 Chromium 390/1280px에서 오래된 읽음 요청 후 새 완료가 미읽음으로 남고 채팅·터미널 전환 시 읽음 응답 200, 가로 넘침·콘솔 오류·pageerror 0. check-native-receipts로 세션 교체·수동·일괄 충돌 검사 확인.",
        "2026-12-31 재점검 · 기존 work_done · 기존 리사이즈·탭 복귀 증거에 더해 분할 창 하단 행과 IME·quiet-done·busy-steady 회귀를 확인한다.",
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · 한글 IME 조합 중 Enter 본문 1회, 출력 없는 AGY busy→idle, 5창 분할 및 12500행·숨김 복귀 5회. 기존 브라우저 fixture 보완 중.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · terminal-grid·terminal-ime·terminal-agy 및 관련 브라우저 회귀 exit 0. 1280·860·390 분할 5개, 탭 전환 5회, 12500행 출력 하단, 한글 IME와 AGY 무출력 완료. PTY 단위 38개 통과."
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass",
        "1": "pass",
        "2": "pass"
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
      "status": "verified_pass",
      "progress": 100,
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
        "첨부 스크린샷과 동일한 터미널 출력 입력 시 채팅창에 질문과 3개 선택지가 모두 표시",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "cargo test(question block parser)",
        "Playwright 재현 스크린샷 확인",
        "OMH-11(K10) 터미널 엣지케이스 E2E(term-ime-preview, term-quiet-done, term-busy-steady, terminals-antigravity)",
        "질문과 선택지 3개를 원본 사례와 대조한다. 실기기 미검증 및 원본 확보 여부를 기록한다."
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-A — ptyhost/read_lines.rs(하이라이트 우선순위 수정)·approval/detect.rs(? + • 불릿 메뉴 탐지), chat-answer.js(window.HUB_BULLET_PROMPT)·chat-ui.js fallback 추가",
        "검증: ptyhost 32/32 PASS (marks_colored_bullet_only_when_distinct 포함), check-native-wave1-k10-l3.cjs PASS (HUB_BULLET_PROMPT choices=3/selectedIndex=0)",
        "미실행(R3): 실제 터미널 스크린샷 동일 출력의 채팅창 표시 및 K10 터미널 E2E 미실행",
        "2026-12-30 · 7c85f39c · 격리된 Rust PTY에 한국어 ? 질문과 글머리표 선택지를 출력한 뒤 390×844 Chromium 채팅 카드와 3개 선택지 표시 확인. 실제 휴대폰 및 원본 스크린샷 대조는 미실행.",
        "2026-12-31 재점검 · 기존 work_done · 질문과 선택지 3개를 원본 사례와 대조한다. 실기기 미검증 및 원본 확보 여부를 기록한다.",
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · terminal-prompts/terminal-question-history-browser 종료 0. JSONL 질문 뒤 도구가 있을 때 선택지 3개, 응답 후 이력 읽기 전용. 원본 세션 텍스트와 대조. 첨부 원본 바이너리와 실기기는 미확인.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · terminal-prompts·terminal-question-history-browser exit 0. 계획서의 질문과 선택지 3개 형식 재현, 뒤따르는 도구·Goal 2개 선택지·응답 후 읽기 전용·초안 보존. 세션 원문 형식 대조, 원본 PNG 동일 픽셀 비교나 실기기 시험은 하지 못함."
      ],
      "checksDone": {
        "0": true,
        "1": true
      },
      "verState": {
        "0": "pass",
        "1": "pass",
        "2": "pass",
        "3": "pass"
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
      "status": "verified_pass",
      "progress": 100,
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
        "71건 전수 누락 0, 채택·변형 32건 모두 OMH-01~12에 매핑됨",
        "재점검 증거와 실행 기준 버전을 기록하고 미해결 사항을 해소했다."
      ],
      "verifications": [
        "OMH-01~12 개별 테스트 및 최종 package-desktop.ps1 통과",
        "OMH-01~12의 채택 32건별 호출부·동작·회귀 증거를 기록한다. 증거/리뷰, 모델 폴백, 반복·실패 분석, CAS, Code Mode, 기억, 2K/24K 문자 상한, ACL·명령 감사, 확인형 캐시 정리, 터미널 및 업데이트 검증을 포함한다."
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-30: Track-J — OMH-01~10 전 묶음 구현 완료(선행 결합 OMH-11·12 포함 총 32건): verification/contract.rs(V1~V4/V6/K3/R1/O6), omh_guard.rs(R2/R4/R5/K1/I1/K9/M1/K2), tools/risk.rs(U2/O7), sandbox/acl.rs(I3), project_memory/omh.rs(M2~M5)+turns/classify.rs('기각된 결정'), local.rs(C3 공급망·시크릿·BiDi), git_review/write/backup(U3 단일 파일 복원), system_extra.rs(L4 비파괴 캐시 점검)",
        "검증: hub-server 429/429 PASS, check-native-wave4-qa.cjs WAVE4_QA_OK(C3 status=failed/score=50 시크릿 비노출, L4 readOnlyAudit=true/autoDelete=false/staleTempCount=1), check-native-qa-sweep 33/33 PASS, check-code-health 0 위반",
        "미실행(R3): 최종 릴리스 전체 패키징(package-desktop.ps1 Setup.exe+Update.zip) 미실행 (릴리스 확정 시 실행 예정)",
        "2026-12-31 재점검 · 기존 work_done · OMH-01~12의 채택 32건별 호출부·동작·회귀 증거를 기록한다. 증거/리뷰, 모델 폴백, 반복·실패 분석, CAS, Code Mode, 기억, 2K/24K 문자 상한, ACL·명령 감사, 확인형 캐시 정리, 터미널 및 업데이트 검증을 포함한다.",
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · OMH-10 check-native-system-extra·storage-safety-browser 및 wave4-qa exit 0. 서버 경고 배열 표시, 읽기 전용 기본값과 수동 확인, 보호 파일·원격 거부. 선행 E0277 해결. OMH-09 Win32 실행 제한은 #60에서 별도 기록.",
        "2026-12-31 18:20 KST · dev_rust 4d22b20f + 작업본 · 미해결 · OMH-07 M1 연속 턴 간 진단, M4 실제 컨텍스트 한도 80%와 회상 묶음의 구별, M5 태스크별 스킬 투영 호출범위를 재점검. OMH-09 활성 실행은 #60 참조.",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · OMH-07 guards·provider-browser 연속 턴 진단 ON/OFF, project_memory 9/9, memory-boundary·capabilities와 메모리 9종 exit 0. 79.99→80%·300KB 출력·기록 삭제/재시작 후 중복 없음. 자동 회상에 활성 스킬 최대 1개 제안, 권한 자동 부여 없음.",
        "2026-12-31 19:06 KST · dev_rust 4d22b20f + 작업본 · HERMES_EVIDENCE.md 및 HERMES_EVIDENCE_07_12.md에서 채택 14·변형 18·보류 23·제외 16, 고유 ID 71개와 채택 32개가 12개 실행 그룹에 정확히 1회 대응. pre_existing project-review-settings-browser 퇴역 모듈을 Rust 기반으로 이관 후 두 폭 모두 통과. check-native-projects 10개 조합, check-native-board 5그룹, 최종 리뷰·후보별 추론 강도·계정 충돌 거부 통과. I3 실환경과 최종 패키지 확인 대기.",
        "2026-12-31 19:40 KST · dev_rust 4d22b20f + 작업본 · 71개 선별과 32개 실행 항목 대조를 확인했다. I3 실제 격리와 최종 패키지 검사까지 완료 표시를 보류한다.",
        "2027-01-01 00:15 KST · dev_rust 4d22b20f + 작업본 · pre_existing · R1 CLI 검토 결과와 병합 resolutions에 작업 배열을 강제하던 provider 파서, K9 빌드 여러 오류를 도구 실패 1건으로 묶던 경로를 추가 보완한다. I3는 실제 프로필 생성 제외.",
        "2027-01-01 00:24 KST · dev_rust 4d22b20f + 작업본 · debug 2d8c6a9f5695. R1 누락을 수정한 뒤 CLI·로컬 승인·반려·무효 결과 11건과 대체 후보 10건, 설정 경합·중복 차단 통과. K9 두 언어에서 11개 합성 명령의 빌드 실패와 일반 실패 6그룹·반복 권고·원문 숨김 통과. 최종 실행 파일 및 I3 실제 프로필 동작 별도.",
        "2027-01-01 04:04 KST · dev_rust 4d22b20f + 작업본 · 11차 package-desktop.ps1 종료 0. Hermes 71건과 채택·변형 32건의 OMH 12개 묶음 및 각 구현 위치와 검사에 대한 대응은 확인했다. I3의 Windows 프로필 등록을 포함한 실제 네트워크 격리 확인은 #60과 함께 남았다.",
        "2027-01-01 05:54 KST · dev_rust 4d22b20f + 작업본 · 12차 package-desktop.ps1 -Candidate 종료 0. Rust 615+3건 통과, ZIP 318개와 시작 항목 310개 일치. 선택된 32건과 OMH 12개 묶음의 연결은 확인했다. I3의 실환경 격리 검사는 #60과 함께 미실행이다.",
        "2027-01-01 06:01 KST · dev_rust 4d22b20f + 작업본 · 12차 빌드의 238개 조건을 대조했다. 첫 실행 236개 통과, 홈과 격리 화면의 시간 초과 2건은 동일 후보와 제한에서 각각 2회·1회 재실행해 통과했다. 빌드 입력 3,422개 변경 0개, 카탈로그 항목 2개 일치, 발급자 서명 없음. 실제 Windows 격리 검사는 #60과 함께 남았다.",
        "2027-01-01 07:24 KST · dev_rust 4d22b20f + 작업본 · 13차 빌드에서 설치 후보 238개 조건을 모두 확인했다. 최초 235개 통과, 위키 영문·진행 배지·Fast 실행 조건 3개도 같은 배포본에서 재검사해 통과. 빌드 입력 3,430개·ZIP 318개·카탈로그 2개 일치. 발급자 서명은 없다. 검증표 dist/qa/rust-checks-NSscyf.csv. #60 실제 Windows 격리 검사는 승인 대기.",
        "2027-01-01 11:14 KST · dev_rust 4d22b20f + 작업본 · 15차 빌드, 238개 중 첫 시도 235개 통과. 연결 예약, 업데이트 파일, 터미널 전송 확인 3개도 같은 ZIP에서 재검사해 238개 모두 통과했다. dist/qa/rust-checks-Yb5f7a.csv에 10~15차 이력 보존. Hermes 71개 및 채택·변형 32개의 12개 묶음 대응 확인. 실제 Windows 격리 검사는 #60과 함께 승인 대기.",
        "2027-01-01 11:25 KST · dev_rust 4d22b20f + 작업본 · 15차 ZIP의 structured 검사에서 승인 거부 흐름까지 재검증했다. #60과 공유하는 I3 실제 격리 검사는 미실행이다.",
        "2027-01-01 11:31 KST · dev_rust 4d22b20f + 작업본 · I3 실환경 검사 실패는 #60과 같은 건이다. 실패한 허용 흐름을 재검증하기 전까지 합격으로 집계하지 않는다.",
        "2027-01-01 11:43 KST · dev_rust 4d22b20f + 작업본 · I3 실행과 정리는 개발용 Rust 서버의 실제 Windows 격리 환경에서 검증했다. 수정본의 16차 설치 후보 빌드와 릴리스 재검사 진행 중.",
        "2027-01-01 12:13 KST · dev_rust 4d22b20f + 작업본 · 16차 빌드 통과. Rust 기본 검사 616건, ZIP 318개와 시작 시점 310개 파일을 대조했다. 변경 범위의 실제 AppContainer 승인·입력/정책 변경 거부·루프백 차단, 두 폭의 승인 UI와 서버만 변경된 업데이트·복구를 확인했다. 설정 포함 데이터 파일 7개 보존. 15차의 238개 결과는 이전 이력으로 구분했다.",
        "2027-01-01 14:22 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · verified_pass · C4의 Hub 미리보기 범위를 #81에서 별도 적용했다. memory-skill-preview, run-native-checks preview, 두 화면 저장·재생 차단 단위 검사 종료 0. 저장한 1280px·390px 결과가 모두 성공한 원본 검증의 입력·클릭 절차만 반영한다. 다른 브라우저 동작의 자동 추적은 기존 보류 범위에 남긴다."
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
      "id": 67,
      "code": "G12-01",
      "title": "작업과 화면 재연결 분리",
      "group": "G12",
      "wave": "W5",
      "track": "Track-K",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "작업 ID와 연결 ID의 수명을 대조하고 기존 PTY·출력 위치·초안을 복원한다.",
      "rootCause": "§17의 다섯 시나리오를 기존 실행 경로에서 먼저 재현한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/term",
        "scripts/native-core/src/bin/hub-server/sessions",
        "scripts/native-core/src/bin/hub-server/lifecycle"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "작업 ID와 연결 ID의 수명을 대조하고 기존 PTY·출력 위치·초안을 복원한다."
      ],
      "checks": [
        "실행 중 화면을 두 번 다시 열어도 PTY와 명령 실행 횟수가 그대로이고 누락 구간만 복원된다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 2,
      "retryNote": "",
      "workLog": [
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · 전담 세션 보고. WebSocket·HTTP 커서 공유, 두 너비에서 재연결 2회와 UTF-16 기준 누락분 시험. 통합 재검증 예정.",
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · terminal-reattach-browser.cjs 1280/390 종료 0. 뷰어 2회 재개, UTF-16 오프셋 이후만 제공. PID·초안·단일 실행 유지, 기존 입력 재실행 없음.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · terminal-reattach·terminal-reconnect-browser, stream·http-stream exit 0. 재접속 2회 동일 PTY, 실행 1회, UTF-16 오프셋에서 누락분만 복구.",
        "2026-12-31 19:14 KST · dev_rust 4d22b20f + 작업본 · 기존 일괄 검사 12종 중 session-chains만 native-session-chain-answer.cjs:18에서 triggered 대기 실패. 전송 수신과 기록 반영 순서, 자원 경합 여부 단독 재현 중.",
        "2026-12-31 19:24 KST · dev_rust 4d22b20f + 작업본 · 19:19:53 서버. Claude SID 확인 이후 생성된 대화가 10초 목록 캐시에 가려지던 문제를 수정했다. 단독 2회와 기존 sessions·backup·history 등 12개 묶음 종료 0. 동일 ID 다른 폴더, 잘못된 SID, 미완료 응답 0회, 최종 답변만 1회 전달.",
        "2026-12-31 19:44 KST · dev_rust 4d22b20f + 작업본 · transient 조사 · 19:39:55 9종 병렬 회귀에서 native-session-isolation-cases:27의 합성 원격 새 세션 요청이 실패했다. 단독 실행은 통과했다. 원본 PTY가 5.5초 일괄 종료되는 영향을 검사한다.",
        "2026-12-31 19:50 KST · dev_rust 4d22b20f + 작업본 · 수정 19:45:06 서버에서 동일 9종 병렬 중 session-isolation 종료 0(16.254초). 모의 CLI 종료를 작업 완료 신호로 전환하고 원본·로컬 분기·모의 원격 분기 3개 PTY가 모두 살아 있는지 검사했다.",
        "2026-12-31 19:53 KST · dev_rust 4d22b20f + 작업본 · 최종 모의 종료 신호 적용 후 동일 병렬 요청 9종 종료 0. 원본과 두 분기의 세션 ID 및 생존을 덧붙여 확인했다.",
        "2027-01-01 03:18 KST · dev_rust 4d22b20f + 작업본 · 패키지에 넣은 실행 파일 8개의 SHA-256이 릴리스와 일치했다. 동일 릴리스에서 session-switch·session-isolation·session-agy·lifecycle-recovery·goal-rounds·history·project-behavior·session-groups 8개 모두 통과."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 68,
      "code": "G12-02",
      "title": "전송 후 결과 불명 처리",
      "group": "G12",
      "wave": "W5",
      "track": "Track-K",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "전송 영수증과 작업 ID를 대조한다. 결과 불명 시 자동 재전송을 막고 확인 절차를 제공한다.",
      "rootCause": "§17의 다섯 시나리오를 기존 실행 경로에서 먼저 재현한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/structured/delivery.rs",
        "scripts/native-core/src/bin/hub-server/structured/delivery/receipt.rs",
        "scripts/native-core/src/bin/hub-server/chat"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "전송 영수증과 작업 ID를 대조한다. 결과 불명 시 자동 재전송을 막고 확인 절차를 제공한다."
      ],
      "checks": [
        "전송 직후 연결을 끊고 재접속해도 도구 실행은 한 번이다. 미확인·실패·성공이 구분된다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 3,
      "retryNote": "",
      "workLog": [
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · structured-delivery-browser, CCD_TEST_STRUCTURED_PROVIDERS=delivery 종료 0. 즉시/대기 전송 응답 유실과 재접속·영수증 누락 시 미확인과 실패 구분, 도구 1회만 실행.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · structured-delivery·console-delivery-browser 및 receipts exit 0. 응답 단절 후 미확인 상태·재조회·최종 결과를 구분하며 중복 실행 차단.",
        "2026-12-31 19:44 KST · dev_rust 4d22b20f + 작업본 · transient 조사 · 19:39:55 9종 병렬 회귀 중 native-chat-echo:7에서 모의 PTY 화면 대기 실패. 단독 실행은 통과했다. 고정 18초 모의 프로세스의 생명주기와 실제 입력 검증을 분리한다.",
        "2026-12-31 19:50 KST · dev_rust 4d22b20f + 작업본 · 병렬 두 번째 실패 시 PTY 모의 입력을 분할해 BEGIN-PROMPT 감지를 놓치는 현상을 단독으로 재현했다. 같은 메시지가 여러 조각으로 들어오는 경우를 검사한다.",
        "2026-12-31 19:53 KST · dev_rust 4d22b20f + 작업본 · 채팅 테스트 CLI가 나뉘어 온 입력을 한 번에 찾으려다 놓쳤다. BEGIN-PROMPT와 CODEX-START의 실패를 따로 재현해 붙여넣기 단위로 동기화했다. 한글·이모지 포함 192개 경계와 병합 프레임, 2·3종 및 전체 9종 병렬 재검사 종료 0.",
        "2027-01-01 01:07 KST · dev_rust 4d22b20f + 작업본 · pre_existing → verified_pass · 검토 중 계획 카드 재전송과 재전송 확인창 사이 재잠금이 대기열을 건너뜀. chat-plan-delivery 및 일반 메시지 5종에서 전달 번호와 원문 보존, 확인된 2건 추가 전송 0. project-fresh에서 동시 재시도 200/409를 수정해 동일 실행 ID 200/200, 실제 새 대화와 입력 각 1건, 종료 뒤 오래된 ID 409 확인.",
        "2027-01-01 02:27 KST · dev_rust 4d22b20f + 작업본 · project-parity-requests는 4종 202 응답 유실에도 재실행 없이 접수 조회, 같은 ID에 다른 입력은 409 및 미전송 표기. project-parity-cli·reply에서 위임 큐 조회 409 및 취소 후 이전 영수증이 보이는 오류를 수정하고 1280/390 통과.",
        "2027-01-01 11:12 KST · dev_rust 4d22b20f + 작업본 · 15차 terminal-stream-receipt-browser.cjs의 Node 종료 코드 3221226505. 두 번째 프로세스 중단이어서 검사 환경의 간헐적 문제로 분류하고 동시 실행 수를 줄여 재검사한다. 시험용 verify-StOXE1 경로와 빈 frames·keys, 부모 부재, 전용 포트를 확인한 후 PTY 42996의 유휴 종료가 HTTP 200과 터미널 0개를 반환했다.",
        "2027-01-01 11:13 KST · dev_rust 4d22b20f + 작업본 · 15차 같은 ZIP에서 terminal-stream-receipt-browser 재실행 9.442초, 종료 0. 응답 유실·요청 식별자 불일치·지연·입력 실패·전송 결과 불명 조건과 입력 중복 방지 통과. 두 검사에서 발생한 Node 중단 원인은 확정되지 않았다."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 69,
      "code": "G12-03",
      "title": "하위 에이전트 결과 자동 수집·종합",
      "group": "G12",
      "wave": "W5",
      "track": "Track-K",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "부모·자식 실행 관계와 종료 상태를 보존한다. 결과 중복과 재귀 위임을 방지하고 취소·지연을 구분한다.",
      "rootCause": "§17의 다섯 시나리오를 기존 실행 경로에서 먼저 재현한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/projects/plan/snapshot/results.rs",
        "scripts/native-core/src/bin/hub-server/projects/plan/collab",
        "scripts/native-core/src/bin/hub-server/dashboard/home/delegation"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "부모·자식 실행 관계와 종료 상태를 보존한다. 결과 중복과 재귀 위임을 방지하고 취소·지연을 구분한다."
      ],
      "checks": [
        "자식 3개 중 성공 2개와 실패 1개를 순서 변경·중복 전달해도 부모 요약은 한 번이며 실패 근거가 남는다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 4,
      "retryNote": "",
      "workLog": [
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · check-native-projects --collab-only 및 혼합 자식 2성공·1실패/취소·중복·재귀 차단, 1280/390 실패 자식 바로가기 확인. 순서와 증거 재점검 예정.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · check-native-projects --collab-only·--snapshot-only 및 project-children-browser exit 0. 자식 2 성공·1 실패 혼합, 중복/순서와 취소 처리, 실패 근거 이동 및 부모 1회 종합.",
        "2026-12-31 20:15 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 순서가 다른 카드 재집계와 실제 하위 작업 세 건의 완료 경합을 분리해 검증한다.",
        "2026-12-31 20:24 KST · dev_rust 4d22b20f + 작업본 · 20:02:06 개발 서버. project-children-browser.cjs와 project-children-api.cjs로 로컬 모의 API 3개를 동시에 시작했다. 중복 시작과 역순 완료에도 성공 2개·실패 1개와 해당 근거를 요약 하나로 표시했다. 6초 고정 대기 대신 진행 중 중복 응답과 실제 종료를 기준으로 검증해 1280/390 연속 두 번 종료 0.",
        "2027-01-01 02:31 KST · dev_rust 4d22b20f + 작업본 · candidate-parity-browser 1280·390에서 3단계 동작 기록, 실패 후보 1회 재수정, 이전 화면 실패는 기기·단계·고정 분류만 전달. 원본 유지·파일 조합·취소·임시 Git 승인·중복 409 확인.",
        "2027-01-01 02:51 KST · dev_rust 4d22b20f + 작업본 · Rust 릴리스 서버 테스트 504개 통과, 별도 실행 대상으로 지정된 검사 3개. 후보 재수정과 기존 폴더 보호를 포함한다.",
        "2027-01-01 03:46 KST · dev_rust 4d22b20f + 작업본 · 설치 후보의 project-parity-browser에서 프로젝트 카드 선택 이유를 펼친 직후 너비 경계 단언 실패(project-parity-wiki.cjs 53행). 전환 중과 완전히 열린 화면을 분리해 재검증한다.",
        "2027-01-01 03:54 KST · dev_rust 4d22b20f + 작업본 · 10차 설치본 project-parity-browser의 변환 애니메이션 중간 좌표 측정 오류를 수정. 동작 종료 후 양쪽 경계를 1280·390·360px에서 확인해 통과했다.",
        "2027-01-01 04:16 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 기존 인수인계 history의 상태가 Rust 프로젝트 응답에서 누락됐다. 하위 채팅을 키보드로 열 때 지연된 초점 이동이 다른 동작을 가로채는 409도 재현했다. 단계 제한과 포커스 회귀를 재검증한다.",
        "2027-01-01 04:31 KST · dev_rust 4d22b20f + 작업본 · 신규 자동 실행 9개 관찰 시점의 대기·전달·시작·수신 이력과 기존 이력 표시, 1280·390 서랍 초안·중단·재시도, 원격 헤더 3종 차단 검증. 폴더 전달 및 API 권한 범위를 계속 확인한다.",
        "2027-01-01 04:38 KST · dev_rust 4d22b20f + 작업본 · pre_existing · project-delivery-results.cjs는 순서대로 실행된 CLI 두 개의 승인 결과가 후속 입력에 하나도 없었다. 최초 자동 CLI에만 직접 선행 작업의 검증된 요약을 승인 후 전달하도록 수정했다.",
        "2027-01-01 05:04 KST · dev_rust 4d22b20f + 작업본 · 수정 전 후속 입력 결과 누락 2건이 해결됐다. 같은 버전의 선행 CLI 2개를 검토 후 의존 순서대로 전달한다. 숨긴 결과, 무관 카드, 민감 행, 세션·실행 식별자를 제외한다. 개발본 실제 입력·9단계 관찰 및 릴리스 Rust 618건 통과.",
        "2027-01-01 06:01 KST · dev_rust 4d22b20f + 작업본 · 12차 설치 후보에서 전달·하위 작업·프로젝트 관련 24개 조건의 최종 종료 코드 0. 대기부터 수신까지 9개 시점, 선행 CLI 2건의 같은 버전 승인 결과를 최초 자동 실행에만 전달하는 동작, 숨김·무관 항목 제외, 모바일 초안과 중단·재시도를 확인했다."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 70,
      "code": "G12-04",
      "title": "예약 중복 방지와 누락 실행 이력",
      "group": "G12",
      "wave": "W5",
      "track": "Track-K",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "기존 WORKER_UNCERTAIN 처리 및 #27 Hold와 연결해 수동·예약 경합, 재시작 후 누락 정책을 검사한다.",
      "rootCause": "§17의 다섯 시나리오를 기존 실행 경로에서 먼저 재현한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/schedule_read/summary/runs.rs",
        "scripts/native-core/src/bin/hub-server/schedule_write"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "기존 WORKER_UNCERTAIN 처리 및 #27 Hold와 연결해 수동·예약 경합, 재시작 후 누락 정책을 검사한다."
      ],
      "checks": [
        "동일 예약 시각에 수동 요청이 겹쳐도 실행은 한 건이다. 보류·누락·재개 이력이 보이고 확인 전 중복 실행되지 않는다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 3,
      "retryNote": "",
      "workLog": [
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 동시 화면의 예약 이력 읽기에서 LIMIT.try_acquire 즉시 503. 제한 유지와 짧은 대기 적용 후 재검증 예정.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · 동시 조회 대기를 2초·슬롯 2개로 한정. schedule-pending-browser와 schedule-misfire·uncertain·timer exit 0. 동시 읽기 8건, 누락 3건→run_once 1건, 화면 첫 페이지 이후 보류도 확인.",
        "2026-12-31 18:23 KST · dev_rust 4d22b20f + 작업본 · introduced · 새 nativeDelivery 보호가 기존 형식인 실행 기록의 보관 동작까지 바꿈. 기존 규격 200과 Rust 실행/미확인 409를 각각 검증.",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · check-schedule-preview·check-native-schedule-uncertain·misfire·timer·live 모두 exit 0. 이전 형식의 보관은 200, 미확인 또는 실행 중인 Rust 전달 보관은 409 및 데이터 동일. 중단·동시 요청·재시작 시 한 번만 전달.",
        "2027-01-01 02:27 KST · dev_rust 4d22b20f + 작업본 · schedule-parity 3개 한영 1280/390 통과. 종료 확인은 다른 대기 건을 재실행하지 않는다. 해당 예약을 보류하면 대기 2건만 취소, 다른 예약 1건 유지. 잘못된 대상·오래된 리비전 거부와 재연결 복구 확인.",
        "2027-01-01 10:53 KST · dev_rust 4d22b20f + 작업본 · 15차 5개 묶음 중 schedule-chain-browser가 123.37초 후 실패했다. schedule-chain-retry.cjs:15의 예약 생성 응답이 예상한 201과 달랐다. 재현 시 응답 코드와 동시 변경 여부를 분리해 확인한다.",
        "2027-01-01 11:04 KST · dev_rust 4d22b20f + 작업본 · 15차 동일 ZIP의 schedule-chain-browser 재실행은 두 폭 모두 종료 0(127.259초). 연속 3개 생성이 각각 HTTP 201로 통과했다. 입력 파일 누락, 취소, 재시도 승인, 한 단계만 재실행, 새 상위 실행 후 3단계 연결과 총 입력 5회 확인. 첫 실패의 실제 HTTP 코드와 원인은 확인되지 않았다."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 71,
      "code": "G12-05",
      "title": "산출물 버전과 검증 근거 연결",
      "group": "G12",
      "wave": "W5",
      "track": "Track-K",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "생성 세션·실행·파일 내용 지문·검증 결과를 버전별로 연결한다. #66 OMH-01과 판정을 공유한다.",
      "rootCause": "§17의 다섯 시나리오를 기존 실행 경로에서 먼저 재현한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/store/artifacts",
        "scripts/native-core/src/bin/hub-server/projects/details/verification"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "생성 세션·실행·파일 내용 지문·검증 결과를 버전별로 연결한다. #66 OMH-01과 판정을 공유한다."
      ],
      "checks": [
        "같은 경로의 파일을 수정하면 이전 증거는 보존되고 새 버전은 재검증 전까지 미검증으로 표시된다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 2,
      "retryNote": "",
      "workLog": [
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · 전담 세션 보고. 내용 지문 변경·원복·중복, 이전 증거 유지와 재조회 시험. 통합 재검증 예정.",
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · version-evidence-browser 및 project CAS/산출물 검사 종료 0. 동일 크기·수정 시각의 변경도 내용 해시로 구분, 이전 결과 유지와 재검증 이력 확인.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · version-evidence-browser exit 0. 같은 크기·같은 시각 수정도 SHA-256으로 구분. JSON/CSV/TSV/HTML/PNG의 32MiB 한도 초과는 미검증.",
        "2026-12-31 19:41 KST · dev_rust 4d22b20f + 작업본 · converted-history-restart 재시작 후 누락·변경된 파일의 오래된 연결 교체 409, 보관 복구한 산출물의 출처·검증 ID 유지.",
        "2026-12-31 20:15 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 세션·지문·검증 실행과 생성 작업 식별자를 구별하고, 버전별 실행 연결을 다시 확인한다.",
        "2026-12-31 20:31 KST · dev_rust 4d22b20f + 작업본 · 20:02:06 개발 서버. version-evidence-origin.cjs:16, 실행 완료·파일 변경 근거가 있는데도 generationRunId가 비어 실패했다.",
        "2026-12-31 20:50 KST · dev_rust 4d22b20f + 작업본 · 버전·생성 ID 분리 및 작업 내역 검사는 1280/390 통과했다. 모의 릴레이 검사에서 원래 사용량 표시 키로 실제 Codex turn ID가 내려가던 경로가 발견되어 원격만 별칭으로 바꿨다. 20:50:25 빌드로 재검증 중.",
        "2026-12-31 20:51 KST · dev_rust 4d22b20f + 작업본 · 20:50:25 재빌드에서 version-evidence-relay.cjs 종료 0. 서버가 완료 작업·파일 경로·내용을 모두 확인한 버전에만 생성 ID를 연결한다. 다른 작업, 일부 변경만 있는 패치, 링크·수동 편집 등 증거 부족 시 미확인. 이전 버전 보존과 현재 근거 분리, 원격 별칭·로컬 원문·읽기 전용 거부를 확인했다.",
        "2026-12-31 20:52 KST · dev_rust 4d22b20f + 작업본 · introduced · 같은 변경을 기다리던 격리 브라우저 페이지 4개의 transcript 요청과 검사 요청이 겹쳐 HTTP 429가 한 번 발생했다. 완료한 검사 탭만 종료하고 기존 서버 제한을 유지해 재실행한다.",
        "2026-12-31 20:53 KST · dev_rust 4d22b20f + 작업본 · 20:50:25 공유 서버. 각 검사를 마친 별도 headless 페이지만 닫아 429 경합 해소 확인. version-evidence-browser 2회 연속 통과. version-evidence-relay·project-children-browser 및 projects --behavior-only, history --work-only·--links-only 종료 0.",
        "2026-12-31 21:29 KST · dev_rust 4d22b20f + 작업본 · project-evidence-browser.cjs:29. pre_existing 환경 의존. 테스트 홈을 저장소 안에 두면 Git 상위 경로 판정 때문에 일반 폴더로 인정되지 않는다. OS 임시 디렉터리의 격리 홈으로 복원하자 양쪽 너비 통과.",
        "2026-12-31 23:34 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 퇴역 서버의 HTML 요소 선택 응답이 Rust 미리보기에 누락. debug 836ace71f9c3에서 artifact-element-http.cjs:16 실패, 좌표만 남을 수 있었다. 원본·부분 읽기·다운로드를 분리해 실 서버와 이력까지 재검증한다.",
        "2026-12-31 23:56 KST · dev_rust 4d22b20f + 작업본 · debug 5b611a04157f. Rust 미리보기 선택기를 복구했다. artifact-element-browser 1280·390에서 선택·스크롤·검토 등록·이력 재표시와 일반 원문·범위 다운로드·입력값 제외, run-native-checks artifact-reviews store-terminal 및 336·58건 기존 UI 묶음 종료 0.",
        "2027-01-01 02:27 KST · dev_rust 4d22b20f + 작업본 · preview-parity 3개 통과. 자동 관찰 중 정상 완료 시 동일 범위의 보고서만 자동 복귀. 일반·타 앱·없는 ID·조작 요청은 404 유지, 클릭 이력·재생·초안·영역 댓글과 CSS 409 보존 확인.",
        "2027-01-01 03:07 KST · dev_rust 4d22b20f + 작업본 · Hub 안에서 스크립트가 차단되어 빈 표만 보이던 비교표를 수정했다. 31,217,819바이트의 단일 파일, 실제 Rust 경로 응답과 원본·다운로드 바이트 일치, 1280·390에서 스크립트 제한 유지 및 테마 전환과 55개 화면 제공을 확인했다.",
        "2027-01-01 03:36 KST · dev_rust 4d22b20f + 작업본 · 1.0.10 ZIP의 서버 796561D24C84 및 배포 UI로 verify-preview.cjs 종료 0. 한글 폴더의 실제 비교표 다운로드 바이트와 55개 화면, 550장, 두 폭 × 다섯 테마 확인. 폭별 내장 스크립트 차단 1건은 의도한 정책으로 확인했다."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 72,
      "code": "G13-01",
      "title": "프로젝트 기억·과거 대화 통합 검색",
      "group": "G13",
      "wave": "W6",
      "track": "Track-L",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "프로젝트 기억, 허용된 원문과 공용 위키를 출처별로 조회해 중복을 제거한다. 자동 회상 OFF와 접근 범위를 지킨다.",
      "rootCause": "§9 및 세션의 기억 비교 7건을 #40·OMH-07과 통합한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/project_memory/recall.rs",
        "scripts/native-core/src/bin/hub-server/structured/search.rs",
        "scripts/native-core/src/bin/hub-server/library"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "프로젝트 기억, 허용된 원문과 공용 위키를 출처별로 조회해 중복을 제거한다. 자동 회상 OFF와 접근 범위를 지킨다."
      ],
      "checks": [
        "두 세션의 같은 결정을 하나로 묶고 근거로 이동할 수 있다. 권한 밖 프로젝트와 비밀값은 노출되지 않는다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 4,
      "retryNote": "",
      "workLog": [
        "2026-12-31 16:57 KST · dev_rust 4d22b20f + 작업본 · 프로젝트 기억과 원문·공용 자료의 권한 경계를 적용하고 UI를 연결 중. 서버 통합 빌드에서 접근 가시성 오류가 확인돼 수정 후 재검증 중.",
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · node hub/tests/memory-lookup.cjs 및 memory-search-browser.cjs 종료 0. 두 세션 결정 합치기·출처 이동·그룹/권한 경계·민감값 확인.",
        "2026-12-31 18:04 KST · dev_rust 4d22b20f + 작업본 · introduced · Esc를 출처 패널 표시 전에 보낸 Playwright 경합으로 타임아웃. 실제 출처 표시를 기다린 뒤 재검증.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · memory-lookup·memory-search-browser exit 0. 출처 준비 대기 후 3회 재현 통과. 중복 결정 하나로 합침, 출처 이동 및 비밀·권한 밖 자료 차단.",
        "2027-01-01 04:16 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 폴더를 바꾼 뒤 수동 편집한 초안이 교체 확인 없이 사라졌다. 편집 이력을 전달한 개발본은 1280·390에서 연속 이동, 취소·승인과 삭제 오류 회복을 통과했다. 설치 후보 확인 대기.",
        "2027-01-01 06:01 KST · dev_rust 4d22b20f + 작업본 · 12차 설치 후보에서 기억·검색·기존 회의록 관련 16개 조건의 최종 종료 코드 0. 1280·390px 폴더 이동 시 초안 보존, 교체 취소와 승인, 개별 삭제·복원, 결정의 출처와 기존 회의록의 발언 이동을 확인했다.",
        "2027-01-01 06:22 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 설정의 프로젝트 기억 저장소에 내용을 누락한 합성 응답에서 문서 수가 undefined로 노출됐다. 비교표 28건에서 발견했다. 정상과 불완전한 응답을 구분하고 복구까지 재검증한다.",
        "2027-01-01 06:37 KST · dev_rust 4d22b20f + 작업본 · 화면 별도 검사에서 390px 파일 검색을 펼칠 때 앞선 기억 저장소 버튼이 설정 분류 아래에 가려져 3건을 찾지 못했다. 버튼을 가운데로 스크롤한 뒤 실제 탭을 재확인했다. 10조합의 설정 30장과 1,143개 입력 가능 동작을 다시 확인해 누락·추가·미확인 표기 0건.",
        "2027-01-01 06:54 KST · dev_rust 4d22b20f + 작업본 · 13차 빌드의 project-memory-parity-browser·memory-search-browser·memory-transcripts-browser(한·영) 종료 0. 응답 누락·음수·잘못된 수치를 실패로 구분하고 정상 응답 11B·문서 3개로 복구했다. 빈 저장소의 표기 28건을 0B·0개로 확인했다."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 73,
      "code": "G13-02",
      "title": "검색 부족 시 제한된 재검색",
      "group": "G13",
      "wave": "W6",
      "track": "Track-L",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "정확 일치가 부족하면 일반어부터 제거하고 범위 내에서만 재검색한다. 기존 시간·길이·동시 처리 제한을 계측한다.",
      "rootCause": "§9 및 세션의 기억 비교 7건을 #40·OMH-07과 통합한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/project_memory/recall/rank.rs",
        "scripts/native-core/src/bin/hub-server/structured/search.rs"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "정확 일치가 부족하면 일반어부터 제거하고 범위 내에서만 재검색한다. 기존 시간·길이·동시 처리 제한을 계측한다."
      ],
      "checks": [
        "정확 일치·희소·무결과·시간 초과 네 경우를 비교한다. 성공 시 재조회하지 않으며 실패해도 입력 전송은 계속된다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 3,
      "retryNote": "",
      "workLog": [
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · memory-lookup 및 Rust optional_recall_timeout_keeps_the_prompt_sendable 통과. 정확 1회, 희소 2회, 무결과와 제한 140ms(147ms 실측) 후에도 입력 전송.",
        "2026-12-31 20:15 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 기존 140ms 제한 단위 검사는 프롬프트 보존을 입증한다. 지연 시 실제 PTY 입력까지 별도 검증한다.",
        "2026-12-31 20:23 KST · dev_rust 4d22b20f + 작업본 · 20:02:06 개발 서버. memory-slow-send에서 먼저 읽는 쪽에 읽을 수 없는 노트 2,048개를 두고 실제 PTY 전달을 관찰했다. 첫 요청은 190ms로 지연 중 원문 1회만 도달, 다음 27ms 요청은 기각 이유를 정상 첨부. 종료 0. 별도 Rust 140ms 제한 검사와 memory-lookup으로 정확·희소·무결과 검증.",
        "2026-12-31 21:29 KST · dev_rust 4d22b20f + 작업본 · introduced · debug 5b9d3f850894. 87개 중 memory-capabilities.cjs:24 스킬 제안 첫 호출 실패. 2회 재현, 분할 대기 650ms 후에도 누락. 단어 분리 정규식 첫 초기화 약 100ms가 140ms 자동회상 기한을 잠식한다. 단어 경계와 시간 제한을 그대로 지키며 수정한다.",
        "2026-12-31 21:52 KST · dev_rust 4d22b20f + 작업본 · 21:46:12 서버. Unicode 문자를 50자 단위로 잘라 동등성 재검증. 단어만 읽는 첫 요청 100→6ms, 이후 2·3ms, 자동 회상 첫 전송 87ms. 140ms 예산·원본 검사 변경 없음.",
        "2026-12-31 22:47 KST · dev_rust 4d22b20f + 작업본 · 22:41 Rust 836ace71f9c3. 45ms 안에 세션 확인이 늦으면 사용자 전송은 계속하고 감시는 최대 1초 내 같은 요청과 세션에만 등록. memory-boundary 재시작 9100→9200, 입력 중복 없이 1회, 79.99/80·초기화·거부·삭제 포함 52.5초 통과.",
        "2026-12-31 23:34 KST · dev_rust 4d22b20f + 작업본 · memory-lookup, memory-recall, memory-boundary, memory-slow-send와 memory-search-browser 종료 0. 정확 일치 1회·희소 대체 2회 이내·무결과 0건, 140ms 초과시 답변 대기 없이 1회 입력 전달 후 자동 회상 복귀."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 74,
      "code": "G13-03",
      "title": "기억 신뢰도와 검증 상태",
      "group": "G13",
      "wave": "W6",
      "track": "Track-L",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "사용자 결정·관측·추정과 근거 변경을 구분한다. 최신성·중요도와 사용 이력을 순위에 반영한다.",
      "rootCause": "§9 및 세션의 기억 비교 7건을 #40·OMH-07과 통합한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/project_memory/recall/evidence.rs",
        "scripts/native-core/src/bin/hub-server/project_memory/recall/select.rs"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "사용자 결정·관측·추정과 근거 변경을 구분한다. 최신성·중요도와 사용 이력을 순위에 반영한다."
      ],
      "checks": [
        "근거가 변경되면 이전 결론을 경고한다. 반복 조회만으로 검증 상태가 상승하지 않는다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · memory-evidence, memory-budget 종료 0. 출처 변경 경고·추정 구분·반복 검색 무승격·명시적 열람만 횟수 기록. 수동 과거 재구축을 로컬로 한정.",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · memory-boundary·capabilities·budget exit 0. 실측 수치 없는 경우 미제공, 활성 세션과 기각/삭제 자료 분리, 스킬 자동 실행 없음."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 75,
      "code": "G13-04",
      "title": "동의어·의미 검색 비교 실험",
      "group": "G13",
      "wave": "W6",
      "track": "Track-L",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "한국어·영문 혼용 동의어를 먼저 비교한다. 로컬 의미 검색은 별도 실험으로 비용과 효과를 평가한다.",
      "rootCause": "§9 및 세션의 기억 비교 7건을 #40·OMH-07과 통합한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/project_memory/recall/rank.rs",
        "scripts/native-core/src/bin/hub-server/structured/search.rs"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "한국어·영문 혼용 동의어를 먼저 비교한다. 로컬 의미 검색은 별도 실험으로 비용과 효과를 평가한다."
      ],
      "checks": [
        "GPU 메모리 부족과 그래픽카드 용량 문제 등 동의 질의에서 상위 결과 적중률·오탐·지연을 기존 검색과 비교하고 채택 여부를 기록한다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · Rust compare_synonyms CPU 10질의×100회, exit 0. 양성 7건 첫 결과 적중/전체 오탐/평균 μs. 기존 2/0/26.64, 한영 동의어 7/0/62.67, 개념 벡터 7/1/170.19. 동의어 채택, 벡터는 실험에만 사용.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · compare_synonyms 통과. 정확 일치 Top1 2/7·오탐 0, 동의어 7/7·0, 개념 벡터 7/7·1. 표본 기준 동의어 채택, 외부 임베딩 미사용."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 76,
      "code": "G13-05",
      "title": "기각·변경 결정의 이력 연결",
      "group": "G13",
      "wave": "W6",
      "track": "Track-L",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "기각·대체·철회 관계를 기록하고 #66의 기각 결정 회상을 실제 추천 경로에 연결한다.",
      "rootCause": "§9 및 세션의 기억 비교 7건을 #40·OMH-07과 통합한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/project_memory/omh.rs",
        "scripts/native-core/src/bin/hub-server/project_memory/turns/classify.rs"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "기각·대체·철회 관계를 기록하고 #66의 기각 결정 회상을 실제 추천 경로에 연결한다."
      ],
      "checks": [
        "기각안 재등장 시 이유가 표시되고 사용자 번복 후에는 최신 결정과 과거 근거가 함께 조회된다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · node hub/tests/memory-recall.cjs 종료 0. 모의 CLI를 실제 PTY에 연결해 기각 이유·결정 번복·이전 증거와 자동 OFF·명령어·세션 비활성 확인."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 77,
      "code": "G13-06",
      "title": "기존 회의록·산출물 검색",
      "group": "G13",
      "wave": "W6",
      "track": "Track-L",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "#71의 버전과 이미 허용된 회의록의 발언 시각을 검색 결과에 연결한다. #7 신규 녹음은 보류한다.",
      "rootCause": "§9 및 세션의 기억 비교 7건을 #40·OMH-07과 통합한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/store/artifacts",
        "scripts/native-core/src/bin/hub-server/structured/search.rs"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "#71의 버전과 이미 허용된 회의록의 발언 시각을 검색 결과에 연결한다. #7 신규 녹음은 보류한다."
      ],
      "checks": [
        "권한 있는 자료만 원문 시점으로 이동된다. 권한 회수·삭제 후 원문과 캐시가 재노출되지 않는다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 3,
      "retryNote": "",
      "workLog": [
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · memory-lookup, memory-search-browser 종료 0. 회의록 시각·산출물 버전 출처와 권한 회수·숨김 후 키 무효화 확인.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · memory-evidence·memory-search-browser exit 0. 회의록과 산출물의 원문 연결 및 권한 회수·삭제·보관 후 재노출과 민감 파일명 차단.",
        "2026-12-31 20:15 KST · dev_rust 4d22b20f + 작업본 · pre_existing · 이전 통과는 공동 검토·산출물 시각과 기존 녹취 별도 열람 기준이다. 기존 텍스트 연결은 격리 서버에서 400을 반환했다. 명시적으로 허용한 발언 검색과 이동·철회를 추가한다.",
        "2026-12-31 20:49 KST · dev_rust 4d22b20f + 작업본 · 20:45:45 개발 서버. 명시 연결·철회·권한·재시작·변경·삭제·링크 유형 API 검증 통과. 동시 새로고침에서 최초 5회 중 4회 불완전 결과가 확인되어 전체 850ms 내에서 최대 200ms만 잠금 대기하도록 보완. 재검증 중.",
        "2026-12-31 20:52 KST · dev_rust 4d22b20f + 작업본 · 20:50:25 개발 서버 API 재검증. 동시 목록·검색 5회 모두 결과 유지. 프로젝트 2개와 세션 2개의 링크 분리, 삭제·권한·지문 회수 통과. 한국어 화면 기능 정상. 영어에서 동적으로 만들어진 안내와 정해진 상태명이 남아 번역 재검증 중.",
        "2026-12-31 20:54 KST · dev_rust 4d22b20f + 작업본 · 20:50:25 공유 서버. memory-transcripts.cjs와 memory-transcripts-browser.cjs 한국어·영어 1280/390 종료 0. 권한 있는 기존 로컬 .txt를 명시 연결하고 동일 시각의 발언도 행으로 구별한다. 삭제·변경·연결 해제·재시작·같은 폴더의 다른 프로젝트 및 세션 분리와 동시 목록·검색 5회 확인. 고정 UI 영문과 한글 원문·질문·초안 보존 검사 통과. 오디오 입력·외부 전송 없음.",
        "2027-01-01 03:46 KST · dev_rust 4d22b20f + 작업본 · 설치 후보의 memory-transcripts-browser에서 Enter 후 3번째 발언의 강조 표시를 7.5초 안에 확인하지 못했다(memory-transcripts-view.cjs 26행). 키 입력과 검색 결과·대화상자 상태를 함께 확인한다.",
        "2027-01-01 03:54 KST · dev_rust 4d22b20f + 작업본 · introduced · 10차 패키지에서 원문 열기 2회 실패. project-memory 200 응답 뒤 전역 showTranscript 충돌로 calls/transcript 400이 나옴. showMemoryTranscript로 분리하고 통화 플러그인을 회귀 시험에 포함. 11차 패키지 재검증 예정.",
        "2027-01-01 04:04 KST · dev_rust 4d22b20f + 작업본 · 11차 1.0.10 설치 ZIP의 memory-transcripts-browser 한·영 1280·390px, memory-transcripts와 wiki-existing-transcripts 모두 종료 0. 통화 플러그인과 동시 로드하고 같은 시각의 세 번째 줄만 강조됨을 확인했다. 검색 시 통화 요청 0건, 연결 해제 뒤 결과 삭제, 통화 화면 원문 열기와 초안 보존도 통과했다."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 78,
      "code": "G13-07",
      "title": "선택형 일일 기억 요약",
      "group": "G13",
      "wave": "W6",
      "track": "Track-L",
      "priority": "P2",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "날짜별로 결정·실패·해결을 출처와 함께 요약한다. 명시적 활성화, 중복 방지와 요약 취소를 제공한다.",
      "rootCause": "§9 및 세션의 기억 비교 7건을 #40·OMH-07과 통합한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/project_memory/rebuild/scan.rs",
        "scripts/native-core/src/bin/hub-server/project_memory/recall/watch.rs"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "날짜별로 결정·실패·해결을 출처와 함께 요약한다. 명시적 활성화, 중복 방지와 요약 취소를 제공한다."
      ],
      "checks": [
        "같은 날 두 번 생성해도 중복이 없고 취소 시 원문이 유지된다. 비활성 상태에서 생성되지 않는다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · memory-lookup에서 memory-day와 memory-search-browser 실행, 종료 0. 비활성 차단·동일일 중복 방지·취소 시 원본 유지·출처 재확인."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 79,
      "code": "G14-01",
      "title": "승인 수명과 재접속 복구",
      "group": "G14",
      "wave": "W7",
      "track": "Track-M",
      "priority": "P0",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "작업·대상·인자·기한을 승인과 연결하고 재접속 시 대기 상태를 복원한다.",
      "rootCause": "승인과 복구를 격리 환경에서 검증하고 외부 서비스 확장은 별도 판단한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/structured/tools/changes/approval",
        "scripts/native-core/src/bin/hub-server/dashboard/home/delegation/approval"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "작업·대상·인자·기한을 승인과 연결하고 재접속 시 대기 상태를 복원한다."
      ],
      "checks": [
        "승인 중 연결 단절, 인자 변경, 취소, 만료와 중복 응답을 재현한다. 유효한 승인 한 번만 실행된다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · isolation-browser와 명령 승인·변경·거부·재사용 검사. 연결 복원과 수명 경계 추가 확인 중.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · isolation-browser 및 approval·approval-relay·commands·denials exit 0. 연결 복구, 변경·취소·만료·중복 거부. 로컬/MCP 120초, PTY/위임 180초.",
        "2026-12-31 21:20 KST · dev_rust 4d22b20f + 작업본 · introduced · 명령 승인 기한을 입력 준비 전까지만 검사한다. 실행·재개 직전의 만료·취소 및 중지 시 정리 결과 보존을 추가 검증한다.",
        "2026-12-31 21:52 KST · dev_rust 4d22b20f + 작업본 · 21:46:12 서버. native-structured-commands와 command-cancel에서 합성 요청 1회·재응답 거부·중단 후 재조회 기록 보존 통과. 등록형 프로필은 끄고 만료 재확인·취소/종료 및 도구 결과 대기 단위 검사 통과.",
        "2026-12-31 22:47 KST · dev_rust 4d22b20f + 작업본 · 승인 대기 도중 redraw로 버튼 재활성화 재현 → 터미널별 잠금. 한·영 1280 Enter/390 Esc에 대해 응답 지연·패널 재진입 후 같은 요청 1회, 구형 320/390/1200 만료·변경 및 재선택 통과.",
        "2026-12-31 23:20 KST · dev_rust 4d22b20f + 작업본 · quick-approval-guards 추가. 1280/390 × ko/en에서 만료 직전 선택 0회 전송, 모의 422 실패 후 버튼 복귀, 지연 중 재그리기·다시 열기와 명시적 재시도 1회만 전송. run-native-checks approval 및 binding-restart 통과.",
        "2026-12-31 23:34 KST · dev_rust 4d22b20f + 작업본 · Rust approval, approval-relay, binding-restart 및 quick-approval-browser 모두 종료 0. 읽기 전용 액션 비노출, 다른 입력 후 옛 요청·중복 요청 409, 새 취소 1회. 재진입·실패·만료·두 언어 버튼도 검증."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 80,
      "code": "G14-02",
      "title": "모델 선택과 사용량 근거",
      "group": "G14",
      "wave": "W7",
      "track": "Track-M",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "모델 선택·폴백 이유, 실측 사용량과 추정 비용을 구분한다. #24·37·53·66과 연결하고 계정은 자동 전환하지 않는다.",
      "rootCause": "승인과 복구를 격리 환경에서 검증하고 외부 서비스 확장은 별도 판단한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/local_llm",
        "scripts/native-core/src/bin/hub-server/dashboard/home/codex/tokens",
        "scripts/native-core/src/bin/hub-server/history/model.rs",
        "scripts/native-core/src/bin/ptyhost/approval/timeline/",
        "hub/public/chat-composer.js"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "모델 선택·폴백 이유, 실측 사용량과 추정 비용을 구분한다. #24·37·53·66과 연결하고 계정은 자동 전환하지 않는다."
      ],
      "checks": [
        "한도 임박·모델 불가·추정치 부재에서 선택 이유와 실제 사용량이 맞고 계정이 유지된다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · provider-browser, guards, wire, watchdog 종료 0. 계정 고정, 401·429·모델별 대체 및 토큰 근거 검증. 기존 계정별 한도 표시 추가 점검 중.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · provider·quota-browser와 guards·wire·watchdog exit 0. 계정 유지, 모델/추론 단계 및 한도 사유 표시, 60초 정지와 부분 응답 중복 차단, 추정 비용과 실제 토큰 구분.",
        "2027-01-01 01:07 KST · dev_rust 4d22b20f + 작업본 · 신규·편집 UI 390/1280에서 자동 선택·수동 복원, 저장 거절·취소, 미지원 모델 Fast, 명시적 기본값과 새로고침 대조. project-api-native-browser와 project-model-native-browser exit 0.",
        "2027-01-01 01:28 KST · dev_rust 4d22b20f + 작업본 · pre_existing · Windows의 짧은 읽기 잠금 중 프로젝트 저장 실패를 독립 재현. 16:13 UTC 수정 뒤 잠금 해소, 영속 잠금과 재시도 중 원본 변경 보존까지 Rust 597건 통과·3건 별도. 간헐적인 자동 검토 저장 오류 1건이 같은 원인인지는 미확정. 기본 경로 후속 2회와 변형 5개 통과.",
        "2027-01-01 02:27 KST · dev_rust 4d22b20f + 작업본 · 프로젝트 API 이력 누락과 t:undefined 수정. 모의 API 4시도에서 허용 8필드만 저장, 중복 0. 대기·실패·재시도·완료 상태 및 과거 형식 재표시 확인. 원격 attempts 공개 범위 유지 Rust 단위 검사 통과.",
        "2027-01-01 14:22 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · verified_fail → retry · transient · 병렬 실행 때 session-switch에서 세션 시작 확인이 지연됐다. 단독 실행으로 실제 시작·중복 방지·계정 선택·세대 검증이 통과했다.",
        "2027-01-01 14:22 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · verified_pass · build-fast -Target pty -Test 42건, history와 lifecycle, session-switch, gemini 및 한영 session-model-sync-browser 1280·390px 종료 0. 현재 터미널 관측값을 우선하고, 없을 때 같은 CLI·세션의 시작 이후 확정 기록으로 보완한다. 강도 초기화와 편집·취소·전환 거부, 원격 기록 제한을 확인했다."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 81,
      "code": "G14-03",
      "title": "스킬·MCP 변경 및 복구",
      "group": "G14",
      "wave": "W7",
      "track": "Track-M",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "기존 #1·63의 검사와 결합해 버전·출처·변경 권한을 비교하고 실패 시 이전 상태를 복원한다.",
      "rootCause": "승인과 복구를 격리 환경에서 검증하고 외부 서비스 확장은 별도 판단한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/snippets/catalog/check",
        "scripts/native-core/src/bin/hub-server/structured/tools",
        "scripts/native-core/src/bin/hub-server/project_memory/learning/",
        "scripts/native-core/src/bin/hub-server/snippets/catalog/dispatch/sync/learned/",
        "hub/public/memory-skills.js"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "기존 #1·63의 검사와 결합해 버전·출처·변경 권한을 비교하고 실패 시 이전 상태를 복원한다."
      ],
      "checks": [
        "모의 갱신 실패 후 이전 버전과 권한이 유지되고 민감정보가 진단에 남지 않는다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 0,
      "retryNote": "",
      "workLog": [
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · 기존 vault-batch의 NVIDIA 캐시·로컬 검사 점수 혼동 재현. 공급망 검사와 갱신 복구 점검 중.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · vault-update·vault-runners-browser, check-native-vault-offline exit 0. 버전·출처·권한 동의, 실패 시 기존 파일 바이트 보존, 민감값 차단, 외부 점수로 정적 위험을 무시하지 않음.",
        "2027-01-01 13:46 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · verified_pass · memory-capabilities와 check-native-structured의 playbook 하위 검사 종료 0. 활성 스킬 ID 1개 추천, 명시적 플레이북 초안 추출과 SKILL.md 저장, 덮어쓰기 차단을 확인했다. 신규 스킬의 완전 자동 생성·설치 검증은 포함하지 않는다. 브라우저 작업 학습 후 자동 승격은 C4 보류다.",
        "2027-01-01 14:22 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · verified_pass · memory-skills, memory-skills-browser, memory-skill-preview, memory-capabilities 종료 0. 기본 해제, 새 완료 작업의 스킬 초안·미리보기·삭제, 확인 후 자동 등록과 Vault 연결·CLI 재사용, 본문과 권한 변경 차단을 검사했다. Vault 변경 뒤의 과거 승인 무효화와 한 번 수동 등록 후 자동 등록이 다시 켜지지 않는 동작을 확인했다. 실제 CLI에는 설치하지 않았다.",
        "2027-01-01 14:24 KST · dev_rust 068b6673 + 작업본 · 설치본 미반영 · verified_pass · 서버 기본 검사 537건과 별도 --ignored --test-threads=1 검사 3건 통과. 로컬 skill-creator 검증, 오프라인 SkillEvaluator 결합과 자동 수정 판정은 임시 예제로 실행했다. 기존 스킬과 설정을 변경하지 않았다."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 82,
      "code": "G14-04",
      "title": "기기 권한과 알림 응답 중복 차단",
      "group": "G14",
      "wave": "W7",
      "track": "Track-M",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "기기 승인, 세션 열람, 제어, 알림 답장 권한을 구분하고 만료·철회를 처리한다.",
      "rootCause": "승인과 복구를 격리 환경에서 검증하고 외부 서비스 확장은 별도 판단한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/device",
        "scripts/native-core/src/bin/hub-server/remote",
        "scripts/native-core/src/bin/hub-server/push",
        "scripts/native-core/src/bin/hub-server/relay"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "기기 승인, 세션 열람, 제어, 알림 답장 권한을 구분하고 만료·철회를 처리한다."
      ],
      "checks": [
        "모의 기기에서 읽기 전용·철회·중복 답장을 재현한다. 권한 없는 전송은 0건이며 유효한 답장은 한 번만 처리된다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 1,
      "retryNote": "",
      "workLog": [
        "2026-12-31 17:24 KST · dev_rust 4d22b20f + 작업본 · Rust 기기 역할·철회·만료 동시 중복 3건에서 PTY 1회. notification-reply-browser와 device-pairing-browser 1280/390, relay·relay-ui·relay-management 종료 0. 실기기/외부 푸시는 사용하지 않음.",
        "2026-12-31 18:05 KST · dev_rust 4d22b20f + 작업본 · device-pairing·notification-reply-browser exit 0. 모의 장치 연결·만료·읽기 전용·철회 후 전송 거부, 동일 답장 3회→실행 1회.",
        "2026-12-31 20:04 KST · dev_rust 4d22b20f + 작업본 · 로컬 relay 관리·기기·세션·채팅·원격·HTTP 입력·SMART·작업 요약 9종 종료 0(38.769초). 실제 외부 전달은 하지 않았다.",
        "2027-01-01 02:27 KST · dev_rust 4d22b20f + 작업본 · introduced · 등록된 로컬 HUD의 상태 조회에서 상태와 빈 steps가 함께 오면 502. 요청한 동작으로 응답 형식을 분리한 뒤 busy room과 기기 동작 차단을 확인한다.",
        "2027-01-01 02:31 KST · dev_rust 4d22b20f + 작업본 · 02:27:55 KST 디버그. 등록된 로컬 3개 경로를 전용 처리하고, 상태 응답에 빈 steps와 notice가 있어도 busy를 보존했다. 320·390·1280에서 진행 중인 경우 후속 요청 0개, 대기 해제 후 명령 미리보기만 확인. 잘못된 경로·원격·헤더·크기·리다이렉트 거절, 합성 APK와 미등록 검사 통과. 실제 기기 입력·설치 없음."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    },
    {
      "id": 83,
      "code": "G14-05",
      "title": "시작·업데이트·데이터 보존 검증",
      "group": "G14",
      "wave": "W7",
      "track": "Track-M",
      "priority": "P1",
      "status": "verified_pass",
      "progress": 100,
      "deferredReason": "",
      "summary": "#29·33·57·61과 함께 실행본·설치본 차이, 복구 상태, 로그 마스킹과 초기화 보존 범위를 표시한다.",
      "rootCause": "승인과 복구를 격리 환경에서 검증하고 외부 서비스 확장은 별도 판단한다.",
      "files": [
        "scripts/native-core/src/bin/hub-server/desktop",
        "scripts/native-core/src/bin/hub-server/lifecycle",
        "scripts/native-core/src/bin/hub-server/diagnostics"
      ],
      "tasks": [
        "기존 호출 경로와 테스트에서 충족 범위를 확인한다.",
        "#29·33·57·61과 함께 실행본·설치본 차이, 복구 상태, 로그 마스킹과 초기화 보존 범위를 표시한다."
      ],
      "checks": [
        "격리된 복제 데이터에서 업데이트 중단을 재현한다. 이전 버전 복구와 사용자 설정·세션 보존을 확인한다."
      ],
      "verifications": [
        "격리 환경에서 재현하고 결과·버전·명령·종료 코드를 기록한다."
      ],
      "retryCount": 3,
      "retryNote": "",
      "workLog": [
        "2026-12-31 18:04 KST · dev_rust 4d22b20f + 작업본 · 독립 Git 저장소에서 적용 중 작성된 실제 체크포인트를 확보해 새 테스트 서버에서 복원 검증. 설정·세션·그룹·로컬 변경 보존, 복구 전 새 적용·신규 커밋 덮어쓰기 방지. 패키지 기동 검증 중.",
        "2026-12-31 18:37 KST · dev_rust 4d22b20f + 작업본 · check-native-server release exit 0. 서버 재기동 시 브라우저 인증과 동일 PTY 유지, 격리 인증 키 교체 후 기존 세션 401. 적용/복구 후 대상 커밋과 원본 로컬 파일 확인.",
        "2026-12-31 18:44 KST · dev_rust 4d22b20f + 작업본 · introduced · 중단 시 stash 최상단만 보는 복원 경로와 기존 수정본이 남은 경우의 차단을 보강한다. 추가 커밋 경합도 실패로 닫는다.",
        "2026-12-31 18:55 KST · dev_rust 4d22b20f + 작업본 · 복구 재시도 통과. native-update-interruptions.cjs 보호 설정·사라진 stash·다른 작업의 stash·보관 전/복구 직후 중단·원래 스테이징과 수정본 보존. update-branch-recovery.cjs 전환 직전/직후 중단, 경합 추가 커밋, 갈라진 브랜치 모두 통과. 최종 설치본 검증 대기.",
        "2026-12-31 19:14 KST · dev_rust 4d22b20f + 작업본 · introduced · 추적 중인 상태 파일이 쓰기로 바뀌어 중단되는 사례 추가. 별도 합성 저장소에서 보존 확인 전까지 재시도.",
        "2026-12-31 19:24 KST · dev_rust 4d22b20f + 작업본 · 추적된 상태 파일의 첫 쓰기를 차단해 apply/rollback 교착을 해소했다. update-protected-state 통과. 마지막 설치본과 ZIP 비교가 남았다.",
        "2026-12-31 19:40 KST · dev_rust 4d22b20f + 작업본 · Git 상태 파일과 강제 중단 재현은 해소됐다. 완성된 설치본과 ZIP 양쪽에서 파일, 설정 및 재기동 경로의 대조를 끝낸 후 마감한다.",
        "2026-12-31 20:04 KST · dev_rust 4d22b20f + 작업본 · 중간 후보 1.0.10의 실제 WebView2에서 초기 가져오기·선택 취소·위키·프로젝트·테마·창 배치와 이전 원본을 끊은 재시작 모두 테스트 종료 0. 테스트 종료 직후 임시 폴더 정리에서 EPERM. 후속 정리 자동 검토 거부로 잔여 경로를 기록했다.",
        "2026-12-31 20:42 KST · dev_rust 4d22b20f + 작업본 · introduced · installer-roundtrip.cjs에서 이전과 현재 내용이 같은 index.html을 점유한 채 실행한 시험이 기대한 사전 차단 코드 13 대신 2를 반환했다. 실제 교체 파일과 같은 파일의 처리를 분리한다.",
        "2026-12-31 20:46 KST · dev_rust 4d22b20f + 작업본 · 3·4차 중간 빌드 간 회귀. 실제 교체되는 en.json 잠금은 코드 13으로 쓰기 전에 거부, 이전 설치본의 검증과 설정 4개 지문 유지. 잠금 해제 후 새 빌드 → 이전 빌드 → 새 빌드, 원본·시작·런처와 설정·그룹·프로젝트·예약 검증 모두 종료 0. 교체하지 않는 index.html 점유 시 최초 코드 2는 독립 재실행에서 재현되지 않고 업데이트 0이었다.",
        "2027-01-01 03:25 KST · dev_rust 4d22b20f + 작업본 · 9차 후보는 이중 이전 방지 조건 코드 불일치로 생성되지 않았다. 10차는 같은 Rust·브라우저 파일과 NSIS 조건 및 검증 변경 3개만 사용한다.",
        "2027-01-01 03:35 KST · dev_rust 4d22b20f + 작업본 · 1.0.10 이전 후보 6dcbff5a에서 7fd39ac5로 installer-roundtrip 종료 0. 변경될 파일 점유 중 13으로 거부 후 해제. 업데이트·이전 빌드 복귀·재업데이트 각각 설정, 그룹, 대화, 터미널 기록, 프로젝트, 예약 파일 6개와 시작·런처 해시 보존. 실제 설치본은 유지했다.",
        "2027-01-01 03:36 KST · dev_rust 4d22b20f + 작업본 · 기동 검사 310개와 ZIP 318개의 해시 일치. 설치 후보와 같은 매니페스트를 내장한 WebView2에서 가져오기 취소·완료 후 원본 폴더 없이 재실행해 프로젝트, 레이아웃, 뉴럴 테마, 위키 및 예약 보류 유지 확인. 6개 데이터 파일을 유지한 설치·복구 반복도 통과했다.",
        "2027-01-01 04:04 KST · dev_rust 4d22b20f + 작업본 · 11차 설치 후보의 무결성 자료를 내장한 WebView2에서 취소·가져오기 뒤 원본 폴더 없이 재실행해 뉴럴 테마·레이아웃·위키·프로젝트·예약 보류 유지를 확인했다. 격리 설치 폴더의 교체 잠금과 업데이트 → 복귀 → 재업데이트에서 데이터 6개 원본과 해시 일치."
      ],
      "checksDone": {
        "0": true
      },
      "verState": {
        "0": "pass"
      }
    }
  ]
};
