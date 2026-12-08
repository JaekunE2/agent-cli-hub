# Clova Note Vault

Agent CLI Hub에서 네이버 클로바노트 전사를 Markdown Vault로 동기화하고, 화자별 전사와 AI 회의 요약을 보는 Windows 앱입니다.

1. CCD 앱스토어에서 **Clova Note Vault**를 설치합니다. Node.js 20 이상과 Python 3.10 이상이 필요합니다. 로그인용 Playwright는 `python -m pip install playwright`로 준비합니다.
2. Hub에서 앱을 시작하고 설정에 네이버 계정을 입력합니다. 첫 로그인 브라우저에서 보호조치나 2단계 인증을 완료합니다. 기존 로그인 세션도 사용할 수 있습니다.
3. **지금 동기화** 또는 **원격 선택**으로 노트를 가져옵니다. 화자 이름, 제목, 검색과 요약은 가져온 노트에서 관리합니다.

기본 Vault는 `~/.clovanote/notes`입니다. 로그인 정보와 세션은 로컬 `~/.clovanote`에 저장합니다. AI 요약을 실행하면 선택한 Hub CLI에 전사 일부를 전달합니다. 자동 요약은 설정에서 켤 수 있습니다.

휴대폰에서 **직접 녹음**하려면 Hub의 HTTPS 주소로 접속한 뒤 마이크 권한을 허용합니다. 녹음 오디오는 Vault에 저장하며, 선택 사항인 `python -m pip install faster-whisper`를 설정하면 Windows PC의 CPU에서 전사합니다. 네이버 클로바노트 앱으로 녹음한 파일도 저장 후 Vault에서 동기화할 수 있습니다. 모바일 Hub에서 노트를 열고 **노트 목록**으로 돌아갈 수 있습니다.

## 원본 프로젝트 및 라이선스

[SH Consulting의 STT](https://github.com/hjsh200219/stt)에서 제공하는 [클로바노트 가져오기](https://github.com/hjsh200219/stt/blob/main/scripts/sources/clovanote/import.py)와 [로그인](https://github.com/hjsh200219/stt/blob/main/scripts/sources/clovanote/login.py) 어댑터를 가져와 수정했습니다. 이 앱은 Windows 실행 환경, Hub 동기화·요약 연동, 전사 뷰어와 로컬 메타데이터 편집을 추가합니다.

STT 어댑터 저작권은 © 2026 SH Consulting입니다. [원본 MIT 라이선스](LICENSE-STT)와 [Hub MIT 라이선스](LICENSE)를 함께 제공합니다.
