# Hub의 Sakuga VFX 예제 31개

설정 → 화면과 효과 → 이펙트 51개 · 컴포넌트 31개에서 `실제 컴포넌트` 또는 `허브 기본 UI`를 검색하면 두 그룹을 구분할 수 있다. 이펙트 51개는 별도다.

예제 31개는 사용자 정의 요소 30종과 버튼의 보조 스타일 1개다. 아래 ID 앞에 `sakuga-`를 붙이면 요소 이름이 된다. `secondary`는 `sakuga-button`의 `variant="secondary"`다.

## 실제 컴포넌트를 사용하는 예제 13개

Sakuga 스타일에서 동작과 VFX가 활성화되면 표시된다. 기본 입력과 숫자, 상태 문구는 효과를 꺼도 유지한다.

| ID | 연결 위치와 데이터 |
|---|---|
| button | AI 간 호출 정책 저장, 프로젝트 기록 열기 |
| secondary | 프로젝트 기억 용량 새로고침 |
| segmented | AI 간 호출 권한 모드, 새 세션의 터미널·채팅 선택 |
| checkbox | AI 간 호출에서 사용할 AI 선택 |
| toggle | SMART, 만화적 표현, 화면 이동 스위치 |
| agent-status | AI 추론, 도구 실행, 답변 생성, 완료 |
| dial | 홈, GPU 목록과 상세의 GPU 사용률 0~100%. RPM 형태만 사용한다. |
| progress | 프로젝트 카드에서 완료한 작업의 비율 |
| stepper | AI 호출의 세션당 상한과 일일 상한 |
| dropzone | 파일 변환기의 원본 파일 선택과 드롭 |
| select | 작업 환경의 알림음과 진동 설정 |
| rating | 스킬 평가의 품질 점수 |
| star-rating | 프로젝트 코드 건강도 점수 |

별은 원점수를 20으로 나눠 반올림한 읽기 전용 표시다. 점수는 숫자로 함께 표시하고, 점검 결과가 없으면 별을 생략한다.

## 허브 기본 UI와 대응하는 예제 18개

아래는 이식 검토 위치다. 현재 해당 요소를 직접 쓰지는 않는다. 예제의 모의 데이터와 자동 재생 동작을 실제 작업에 연결하지 않는다.

| ID | 후보 위치 | 이식할 때 유지할 동작 |
|---|---|---|
| composer, input | 대화 입력, 검색 | 한글 조합, 붙여넣기, 첨부 |
| radio | 단일 선택 항목 | 실제 값 저장, 비활성 상태 |
| slider | 패널 너비 | 포인터 이동, 최소 너비 |
| tabs | 세션 보기, 화면 전환 | 방향키, 현재 선택, 미확인 개수 |
| command | 빠른 이동 | 단축키, 검색 결과 이동 |
| copy | 메시지와 코드 복사 | 클립보드 성공 및 실패 안내 |
| pull-refresh, swipe-deck | 모바일 새로고침, 메시지 밀기 | 스크롤, 뒤로 가기, 선택 영역 |
| accordion | 접이식 정보 | 열림 상태와 키보드 조작 |
| dialog, popover | 대화상자, 추가 작업 메뉴 | 포커스 복원, Esc 닫기 |
| toast, notify-stack | 단일 알림, 여러 알림 | 오류 문구, 확인과 해제 |
| tooltip | 세션 도움말, 코드 미리보기 | 키보드 접근, 화면 경계 |
| sortable | 세션과 그룹 정렬 | 순서 저장, 터치 조작 |
| hold-button | 파일 링크 길게 누르기 | 짧은 클릭과 취소 구분 |
| otp | Delta Hub 인증번호 | 자동 완성과 붙여넣기 |

## 확인한 소스

- `hub/public/sakuga-core.js`와 `hub/public/sakuga-controls.js`에서 요소를 정의한다.
- `hub/public/sakuga-preview.js`가 예제별 옵션을 설정한다.
- `hub/public/app.js`의 예제 검색과 `hub/public/sakuga-hub.js`의 표시 조건을 함께 확인한다.
- `hub/tests/sakuga-live-browser.cjs`가 두 그룹의 개수, 선택과 증감, 홈 호버와 효과 해제를 검사한다.
