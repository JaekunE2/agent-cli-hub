# Clova Note Vault

Agent CLI Hub에서 네이버 클로바노트 전사를 Markdown Vault로 동기화하고, 화자별 전사와 AI 회의 요약을 보는 Windows 앱입니다.

1. CCD 앱스토어에서 **Clova Note Vault**를 설치합니다. Node.js 20 이상과 Python 3.10 이상이 필요합니다. 로그인용 Playwright는 `python -m pip install playwright`로 준비합니다.
2. Hub에서 앱을 시작하고 설정에 네이버 계정을 입력합니다. 첫 로그인 브라우저에서 보호조치나 2단계 인증을 완료합니다. 기존 로그인 세션도 사용할 수 있습니다.
3. **오디오 업로드**에서 M4A, MP3, AAC, AMR, WAV 파일을 최대 10개 고르거나 데스크톱에서 끌어다 놓은 뒤 **네이버로 업로드**를 누릅니다. 파일마다 최대 300MB이며, Hub가 순서대로 네이버에 전사를 요청합니다. 파일별 상태와 오류를 확인하고 완료된 항목의 **노트 열기**를 누릅니다.
4. 기존 네이버 노트는 **지금 동기화** 또는 **원격 선택**으로 가져옵니다. 화자 이름, 제목, 검색과 요약은 가져온 노트에서 관리합니다.
5. 목록에서 빼려는 노트를 열어 **목록에서 숨기기**를 누릅니다. **숨긴 노트**에서 해당 노트를 열고 **목록에 복원**할 수 있습니다. 이 동작은 Hub 목록 표시만 바꾸며 Markdown 파일과 네이버 원본은 유지됩니다.
6. 저장된 Markdown과 요약 파일을 정리하려면 **Vault 파일 삭제**를 누릅니다. 파일은 Vault의 .clova-trash 폴더로 이동합니다. **폴더 열기**에서 Windows PC의 경로를 복사하거나 휴지통을 열어 복구할 수 있습니다. 네이버에 원본이 남아 있으면 동기화로 다시 가져올 수 있습니다.

기본 Vault는 `~/.clovanote/notes`입니다. 로그인 정보와 세션은 로컬 `~/.clovanote`에 저장합니다. AI 요약을 실행하면 선택한 Hub CLI에 전사 일부를 전달합니다. 자동 요약은 설정에서 켤 수 있습니다.

오디오 업로드는 Hub PC의 Playwright Chrome/Edge에서 네이버 공식 웹 업로드 화면을 사용합니다. 네이버 세션이 만료되면 로그인 후 다시 시도하세요. 노트 생성 후 전사가 지연된 경우 **전사 다시 확인**으로 이어서 가져올 수 있습니다. 모바일 Hub에서 노트를 열고 **노트 목록**으로 돌아갈 수 있습니다.

## 전사 결과 활용

| 클로바노트 기능 | Hub에서 쓰는 방법 |
| --- | --- |
| 주요 주제, 다음 할 일, 시간대별 요약 | 요약 서비스에서 **네이버 클로바노트**를 선택하고 **네이버 요약**을 누릅니다. 이미 저장된 요약은 그대로 가져옵니다. 새 요약은 네이버 계정에도 저장되며, 한국어로 전사한 노트와 계정의 요약 가능 횟수가 필요합니다. **Hub AI**도 직접 선택할 수 있습니다. [네이버 AI 요약 안내](https://help.naver.com/service/24269/contents/20568?lang=ko&osType=PC) |
| 주요 키워드와 화자별 전사 | 가져온 노트에서 주요 키워드를 보고, 화자와 문구로 전사를 필터링합니다. |
| 전사·요약 내보내기 | **MD 다운로드**는 전사를, **AI 요약** 탭의 **요약 다운로드**는 Hub 요약을 저장합니다. [네이버 다운로드 안내](https://help.naver.com/service/24269/contents/12831?lang=ko&osType=PC) |
| 네이버에서 만든 요약, 메모, 하이라이트 | 네이버 요약은 Vault에 가져올 수 있습니다. 메모와 하이라이트는 네이버 클로바노트에서 확인하거나 내려받습니다. |

## 터미널에서 녹음 파일 처리

앱스토어에서 설치하면 Hub에 **ccd clova-note** 명령이 추가됩니다. Hub PC에서 작업할 녹음 파일의 경로를 지정하세요. 명령은 파일을 열어 확장자·내용 헤더·크기를 확인하고, 유효한 파일을 전사 대기열에 접수합니다.

~~~powershell
ccd clova-note upload "D:\Recordings\회의.m4a" "D:\Recordings\통화.wav" --wait
ccd clova-note upload "D:\Recordings\회의.m4a" --summarize
ccd clova-note status --json
~~~

**--wait**는 Vault 파일명을 출력할 때까지 기다립니다. **--summarize**를 요청하면 전사 후 네이버 클로바노트에도 요약을 요청하고 가능한 경우 결과를 Vault에 저장합니다. 파일 경로를 받지 못한 에이전트는 작업 폴더나 Hub 첨부 파일에서 사용자가 지정한 파일을 찾고, 후보가 여러 개면 확인한 뒤 명령을 실행합니다.

## 원본 프로젝트 및 라이선스

[SH Consulting의 STT](https://github.com/hjsh200219/stt)에서 제공하는 [클로바노트 가져오기](https://github.com/hjsh200219/stt/blob/main/scripts/sources/clovanote/import.py)와 [로그인](https://github.com/hjsh200219/stt/blob/main/scripts/sources/clovanote/login.py) 어댑터를 가져와 수정했습니다. 이 앱은 Windows 실행 환경, Hub 동기화·요약 연동, 전사 뷰어와 로컬 메타데이터 편집을 추가합니다.

STT 어댑터 저작권은 © 2026 SH Consulting입니다. [원본 MIT 라이선스](LICENSE-STT)와 [Hub MIT 라이선스](LICENSE)를 함께 제공합니다.
