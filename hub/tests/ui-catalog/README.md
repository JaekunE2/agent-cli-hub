# Hub Sakuga UI 비교표

Hub의 테스트 화면에서 표본을 수집하고 로컬 HTML 파일로 만듭니다. Hub 서버를 재시작하거나 실사용 계정을 연결할 필요가 없습니다. Playwright가 설치된 hub 폴더에서 빈 출력 폴더를 지정해 실행합니다.

```powershell
$out = Join-Path $env:TEMP ('hub-ui-' + [guid]::NewGuid())
node tests/ui-catalog/collect.cjs $out 1280-light 390-light 1280-dark 390-black
node tests/ui-catalog/samples.cjs $out
node tests/ui-catalog/build.cjs $out
```

결과는 출력 폴더의 `Hub-Sakuga.html`입니다. 선택 사항으로 비교표의 정적 캡처를 같은 폴더에 `preview.png`로 저장하고 build를 다시 실행하면 스크립트가 차단된 미리보기에서도 표시됩니다.

- 비교 후보는 같은 폭, 테마, 선택자, 상태에서 높이·글자 크기·반경·테두리 너비가 다른 대표 사례와 크기·넘침·대비 확인 대상을 보여줍니다. 동일 선택자를 쓰는 다른 기능도 포함될 수 있습니다.
- 전체 요소는 테스트 데이터로 표시한 화면에서 보인 요소를 묶습니다. 설정에 따른 숨김, 호버, 작업 중에만 나타나는 상태는 누락될 수 있습니다.
- 원본 예제는 현재 Hub에서 사용하는 묶음의 구성입니다. AI Relay는 Hub의 테마를 공유하는 프레임에서 수집합니다.
- 코드 위치는 정적 태그와 생성 구문을 검색한 결과입니다. 주석, 미사용 템플릿 및 동적 요소가 포함되거나 누락될 수 있습니다.
