# Hub Sakuga UI 비교표

Hub의 테스트 화면에서 표본을 수집하고 로컬 HTML 파일로 만듭니다. Hub 서버를 재시작하거나 실사용 계정을 연결할 필요가 없습니다. Playwright가 설치된 hub 폴더에서 빈 출력 폴더를 지정해 실행합니다.

```powershell
$out = Join-Path $env:TEMP ('hub-ui-' + [guid]::NewGuid())
node tests/ui-catalog/collect.cjs $out 1280-light 390-light 1280-dark 390-dark 1280-black 390-black 1280-neural 390-neural 1280-matrix 390-matrix
node tests/ui-catalog/samples.cjs $out
node tests/ui-catalog/build.cjs $out
node tests/ui-catalog/verify.cjs $out
node tests/ui-catalog/collect.cjs $out --trial 1280-light 390-light 1280-dark 390-dark 1280-black 390-black 1280-neural 390-neural 1280-matrix 390-matrix
$env:HUB_NATIVE_DEV = '1'
node tests/ui-catalog/verify-preview.cjs $out
```

`--trial`은 화면에 보이는 버튼, 링크, 탭, 입력란, 선택 메뉴와 포커스 가능한 요소를 다시 찾습니다. 비활성 표본은 제외하고 Playwright의 클릭 또는 터치 준비 검사를 실행합니다. 결과는 모드별 `*-trial.json`에 기록합니다. 버튼을 누른 뒤 발생하는 저장·복구·전송은 [동작별 검사](../../../docs/workplan/UI_ACTIONS.md)에서 따로 확인합니다.

실제 입력을 재현할 때는 위 비교표에 대응하는 합성 자료 `UI-Actions.csv`를 출력 폴더에 둡니다. 기존 로그를 덮어쓰지 않도록 새 파일 이름을 사용합니다.

```powershell
node tests/ui-catalog/activate-cases.cjs "$out/UI-Actions.csv" "$out/cases.json"
node tests/ui-catalog/activate.cjs "$out/cases.json" "$out/events.jsonl" all
node tests/ui-catalog/activate-report.cjs "$out/cases.json" "$out/UI-Events.csv" "$out/events.jsonl"
```

마지막 인수 `all` 대신 `main`, `project`, `settings`, `wiki`, `relay` 또는 쉼표로 구분한 번호를 넣을 수 있습니다. 보고서에는 분할 로그와 재시도 로그를 실행 순서대로 전달합니다. 번호가 누락되면 중단하며 마지막 시도에 오류가 남으면 실패합니다. 화면 폭, 유형, 요소 식별자, 표시 문구, 상태와 같은 화면 내 순서가 같은 조합은 대표 테마 하나에서 실제 조작합니다. 네트워크·파일·클립보드 동작은 격리됩니다. 별도 동작 검사에서 저장과 복구까지 검증합니다.

화면과 테마가 다른 모든 조합을 다시 실행하려면 아래처럼 원본 행 번호를 유지합니다. 각 묶음은 2,000건 이내로 유지하고, 실패한 번호는 다른 로그로 재검사합니다. 보고서는 실행 순서대로 모든 로그를 읽습니다.

```powershell
node tests/ui-catalog/activate-cases.cjs "$out/UI-Actions.csv" "$out/all.json" --all-screens
$logs = foreach ($i in 1..10) {
  $log = "$out/screen-$i.jsonl"
  node tests/ui-catalog/activate.cjs "$out/all.json" $log "$i/10" | Out-Host
  $log
}
node tests/ui-catalog/activate-report.cjs "$out/all.json" "$out/all-events.csv" @logs
node tests/ui-catalog/verify-responses.cjs
```

비활성 제어는 입력 가능 표본과 구분합니다. 비활성 제어의 위치에 실제 포인터 입력이 도달했는지 확인합니다. `disabled`는 포커스와 작동이 막혀야 합니다. `aria-disabled`만 있는 제어는 키보드로 접근해 Enter를 눌러도 값이나 비활성 상태가 바뀌지 않고 변경 요청이 없어야 합니다.

```powershell
node tests/ui-catalog/disabled-cases.cjs "$out" "$out/disabled.json"
node tests/ui-catalog/activate.cjs "$out/disabled.json" "$out/disabled.jsonl" all
node tests/ui-catalog/activate-report.cjs "$out/disabled.json" "$out/UI-Disabled.csv" "$out/disabled.jsonl"
```

마지막 미리보기 명령은 미리 빌드한 Rust 개발 서버와 테스트용 한글 경로에서 실행합니다. 원본과 다운로드의 바이트 일치, 미리보기의 스크립트 제한, 위키 첫 화면, 테마 선택과 이미지 로드를 확인합니다.

결과는 출력 폴더의 `Hub-Sakuga.html`입니다. Hub의 미리보기에서는 스크립트를 사용하지 않고 테마 선택과 화면별 펼치기를 지원합니다. 파일을 브라우저로 열면 요소 검색과 확대, 코드 위치가 추가됩니다. 두 방식은 하나의 이미지 묶음을 공유합니다.

- 화면 보기에서 테마와 화면을 고르면 데스크톱과 모바일을 나란히 비교하고, 확대하거나 해당 상태의 요소로 이동할 수 있습니다. 단일 HTML에는 크기가 줄어드는 이미지에 한해 같은 해상도의 WebP를 사용합니다. 원본 PNG는 수집한 JSON에 보존합니다.
- 비교 후보는 같은 폭, 테마, 선택자, 상태에서 높이·글자 크기·반경·테두리 너비가 다른 대표 사례와 크기·넘침·대비 확인 대상을 보여줍니다. 동일 선택자를 쓰는 다른 기능도 포함될 수 있습니다.
- 5개 테마를 1280px와 390px에서 비교합니다. 뉴럴과 매트릭스는 앱의 전용 효과를 유지합니다. 위키는 문서·버전 기록·휴지통·편집·블록 삽입과 탭/카드·토글/콜아웃·코드·수식/차트·참조·다이어그램·HTML까지 12개 상태를 수집합니다. 프로젝트는 수동 Fast·단계별 API·자동 선택 설정을 포함합니다.
- 전체 요소는 테스트 데이터로 표시한 화면에서 보인 요소를 묶습니다. 설정에 따른 숨김, 호버, 작업 중에만 나타나는 상태는 누락될 수 있습니다.
- 원본 예제는 현재 Hub에서 사용하는 묶음의 구성입니다. AI Relay는 Hub의 테마를 공유하는 프레임에서 수집합니다.
- 코드 위치는 정적 태그와 생성 구문을 검색한 결과입니다. 주석, 미사용 템플릿 및 동적 요소가 포함되거나 누락될 수 있습니다.
