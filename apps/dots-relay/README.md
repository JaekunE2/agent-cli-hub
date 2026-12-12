# Dots ↔ Pickle 릴레이

Agent CLI Hub에서 ChatGPT Dots와 Pickle Link의 연결된 작업을 백그라운드로 중계합니다. 사용하려면 Hub에서 Dots 계정 및 Pickle Link를 준비한 뒤 앱스토어에서 설치하고 시작합니다.

- 연결된 작업의 연속 응답을 묶어 전달합니다. 기본 상한은 50왕복입니다.
- 사용자가 직접 개입하면 해당 자동 중계를 일시정지합니다.
- 상태 파일은 `~/.agent-cli-hub/apps/dots-relay/state.json`에 저장합니다.
- 기본 웹 포트는 4789, 루프백 게이트웨이 포트는 7795입니다.
