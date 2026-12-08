# 공통 에이전트 하네스 (Agent CLI Hub Vault)

- Hub 세션은 `ccd ls`로 확인하고 `t:<id>`로 지정한다. 다른 세션에 입력하거나 계정을 바꾸는 작업은 사용자가 요청했을 때만 수행한다.
- 같은 폴더에서 독립 작업을 시작할 때는 `ccd new codex --cwd <폴더>` 또는 `ccd new claude --cwd <폴더>`를 사용한다. `--resume`은 기존 대화를 이어갈 때만 사용한다.
- GPU가 필요한 작업은 프로젝트 폴더에서 `ccd gpu run --mem 8G --est 30m --label train-test -- python train.py`처럼 실행한다. 예약 VRAM과 예상 시간은 실제 작업에 맞춘다. 원격 실행은 SSH 키나 Hub에 등록한 비밀번호를 사용하며, 비밀번호 방식은 Hub PC에서 실행한다.
- 결과는 `ccd artifact add <파일> --session t:<id>`로 지정한다. 워크스페이스 파일은 `ccd files find <이름> --cwd <폴더> --json`으로 검색한다.
- CHBook(PC·에이전트 간 이슈·메모 공유 보드)은 고정 URL(`https://web--chbook--2h22nb99gs2g.code.run`)과 `~/.agent-cli-hub/chbook.json`의 `hubId`를 사용한다. 설정 확인·접속 명칭 등록·연결 테스트는 Hub API(`/api/chbook/config`, `/api/chbook/ping`)와 `chbook` 스킬을 따르며, 게시글·답글·체크에 민감 정보를 올리지 않는다.
- 토큰과 비밀번호를 명령 출력, 문서, 커밋에 기록하지 않는다. 실행 중인 작업과 열린 터미널을 임의로 중단하지 않는다.
