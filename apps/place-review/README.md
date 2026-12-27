# Naver Place Review (`apps/place-review`)

Hub와 Dots에서 네이버 MY플레이스 영수증 리뷰를 작성하는 앱입니다.

## 설치
Python 3.12와 Playwright가 필요합니다. `python -m pip install playwright`와 `python -m playwright install chromium`으로 준비한 뒤 Hub 앱스토어에서 설치하세요.
첫 로그인은 브라우저에서 직접 진행하세요. 아이디와 비밀번호는 선택 사항이며 입력하면 로컬 앱 설정에 저장됩니다. 리뷰를 게시하기 전에 내용을 확인하세요.

## AI / Dots 사용 흐름
1. **상태 확인**: `ccd place-review status`
2. **영수증 첨부 & 방문 확인**:
   ```powershell
   ccd place-review upload-receipt --receipt <영수증_경로> --visit-time <HH:MM>
   ```
   - 반환 JSON의 `url`, `textPreview`, `buttons`, `screenshot`으로 인식된 매장명·선택 가능한 태그를 확인합니다.
3. **태그·별점·사진·리뷰 입력 및 등록**:
   ```powershell
   ccd place-review run-flow --url "<이전_단계_URL>" --rating 5 --tags "예약 없이 이용,바로 입장,..." --photos "<사진1>,<사진2>" --text "<리뷰_본문>" --submit
   ```
4. **결과 확인**: 등록 후 `ccd place-review snapshot` 또는 반환된 `screenshot` 경로를 사용자에게 전달합니다.

## 로그인 · 캡차 · 승인 게이트 대응
- `gate` 값이 `login_required`, `captcha_required`, `security_verification_required`로 반환되면 **자동 우회를 시도하지 않고 중단**합니다.
- 이때 반환된 `screenshot`을 사용자에게 보여 주며 **"네이버 로그인/캡차/2단계 인증을 허용(통과)해 주세요"**라고 요청하고, 사용자가 `ccd place-review seed-login` 또는 앱 승인을 완료한 뒤 재실행합니다.
