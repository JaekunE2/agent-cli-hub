# Clova Note Vault

Agent CLI Hub에서 네이버 클로바노트 전사를 Markdown Vault로 동기화하고, 화자별 전사와 AI 회의 요약을 보는 Windows 앱입니다.

1. CCD 앱스토어에서 **Clova Note Vault**를 설치합니다. Node.js 20 이상과 Python 3.10 이상이 필요합니다. 로그인용 Playwright는 `python -m pip install playwright`로 준비합니다.
2. Hub에서 앱을 시작하고 설정에 네이버 계정을 입력합니다. 첫 로그인 브라우저에서 보호조치나 2단계 인증을 완료합니다. 기존 로그인 세션도 사용할 수 있습니다.
3. **오디오 업로드**에서 M4A, MP3, AAC, AMR, WAV 파일(최대 300MB)을 고르거나 데스크톱에서 업로드 영역에 끌어다 놓은 뒤 **네이버로 업로드**를 누릅니다. 연결된 계정의 클로바노트에 파일이 올라가며, 화면에서 Hub 전송, 네이버 업로드, 전사, Vault 저장 상태를 확인할 수 있습니다. **Vault 노트 열기**로 결과를 엽니다.
4. 기존 네이버 노트는 **지금 동기화** 또는 **원격 선택**으로 가져옵니다. 화자 이름, 제목, 검색과 요약은 가져온 노트에서 관리합니다.
5. 목록에서 빼려는 노트를 열어 **목록에서 숨기기**를 누릅니다. **숨긴 노트**에서 해당 노트를 열고 **목록에 복원**할 수 있습니다. 이 동작은 Hub 목록 표시만 바꾸며 Markdown 파일과 네이버 원본은 유지됩니다.

기본 Vault는 `~/.clovanote/notes`입니다. 로그인 정보와 세션은 로컬 `~/.clovanote`에 저장합니다. AI 요약을 실행하면 선택한 Hub CLI에 전사 일부를 전달합니다. 자동 요약은 설정에서 켤 수 있습니다.

오디오 업로드는 Hub PC의 Playwright Chrome/Edge에서 네이버 공식 웹 업로드 화면을 사용합니다. 네이버 세션이 만료되면 로그인 후 다시 시도하세요. 노트 생성 후 전사가 지연된 경우 **전사 다시 확인**으로 이어서 가져올 수 있습니다. 모바일 Hub에서 노트를 열고 **노트 목록**으로 돌아갈 수 있습니다.

## 원본 프로젝트 및 라이선스

[SH Consulting의 STT](https://github.com/hjsh200219/stt)에서 제공하는 [클로바노트 가져오기](https://github.com/hjsh200219/stt/blob/main/scripts/sources/clovanote/import.py)와 [로그인](https://github.com/hjsh200219/stt/blob/main/scripts/sources/clovanote/login.py) 어댑터를 가져와 수정했습니다. 이 앱은 Windows 실행 환경, Hub 동기화·요약 연동, 전사 뷰어와 로컬 메타데이터 편집을 추가합니다.

STT 어댑터 저작권은 © 2026 SH Consulting입니다. [원본 MIT 라이선스](LICENSE-STT)와 [Hub MIT 라이선스](LICENSE)를 함께 제공합니다.
