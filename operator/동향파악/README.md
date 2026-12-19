# AI 동향파악

Windows용 앱입니다. Python 3.12와 인터넷 연결이 필요하며, 한국어 요약에는 로그인된 Codex 또는 Antigravity CLI가 필요합니다. 설치 폴더에 수집 데이터와 리포트가 저장됩니다.

1. ZIP을 쓰기 가능한 폴더에 풉니다.
2. 해당 폴더에서 `powershell -NoProfile -File .\setup.ps1`을 실행합니다. 의존성은 이 폴더의 `.venv`에 설치됩니다.
3. 허브에서 **Apps → 앱 추가 → 폴더에서 app.json 가져오기**를 눌러 압축을 푼 폴더를 등록합니다. 앱에서 **금일 동향 수집 실행 → 한국어 요약 생성**을 누르면 결과 리포트가 열립니다.

Hub의 **앱 설정 → 요약·추천 CLI / 계정**에서 Codex(기본) 또는 Antigravity(AGY)와 해당 CLI에 등록된 계정을 선택합니다. 계정을 지정하지 않으면 CLI의 기본 로그인을 사용합니다. 수동 및 예약 요약은 실행 시점에 저장된 설정을 사용합니다. agy-swap Google 계정을 지정하면 요약 실행 시 이 PC의 활성 AGY 로그인이 전환됩니다.

허브 없이 로컬에서 실행할 때는 설치 폴더에서 아래 순서로 실행한 뒤 `산출물` 폴더의 날짜별 HTML을 엽니다.

```powershell
.\.venv\Scripts\python.exe -B .\scraper.py
.\.venv\Scripts\python.exe -B .\summarize.py
```

로컬 실행에서 Antigravity를 사용하려면 요약 전에 PowerShell에서 `$env:TREND_SUMMARY_CLI = 'agy'`를 설정합니다.
