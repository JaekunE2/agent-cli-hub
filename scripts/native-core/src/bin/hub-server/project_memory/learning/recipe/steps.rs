// Closed vocabulary: neither transcripts nor browser input can become executable instructions.
pub(super) const TOPICS:&[(&str,&[&str],&str,&str)]=&[
    ("browser",&["브라우저","웹 폼","browser","playwright","웹 양식"],"브라우저 동작 검증","테스트용 데이터와 예상 화면을 먼저 정하고 외부 전송이 없는 격리 환경을 사용합니다."),
    ("ui",&["레이아웃","화면","버튼","모바일","반응형","스타일","css","layout","frontend"," ui"],"화면 배치와 상호작용","변경 전 화면을 기준으로 영향을 받는 요소와 화면 크기를 정합니다."),
    ("build",&["빌드","컴파일","build","compile","cargo"],"빌드 오류 해결","먼저 실패한 빌드 대상과 도구 버전을 확인하고 최초의 원인 오류를 찾습니다."),
    ("api",&["api","엔드포인트","endpoint","요청 처리","응답 처리"],"API 동작 검증","기존 요청과 응답 형식을 확인하고 정상·빈 입력·오류 조건을 분리합니다."),
    ("data",&["마이그레이션","데이터베이스","스키마","database","migration","sql"],"데이터 변경 검증","변경 전후의 행 수와 제약 조건을 대조할 수 있는 합성 데이터를 사용합니다."),
    ("docs",&["문서","설명서","가이드","readme","documentation"],"문서 갱신","실제 구현과 사용자의 실행 순서를 기준으로 예시와 용어를 확인합니다."),
    ("fix",&["오류","버그","장애","복구","수정","bug","fix","regression"],"결함 재현과 복구","관찰한 증상과 기대 결과를 구분하고 재현에 필요한 최소 조건을 정합니다."),
    ("tests",&["테스트","회귀","검증","test","verify"],"회귀 검증","변경한 동작과 기존 사용자 흐름을 별도 사례로 나눕니다."),
];
pub(super) const ACTIONS:&[(&str,&[&str],&str)]=&[
    ("repro",&["재현","reproduc"],"격리 환경에서 같은 현상을 재현하고 기준 결과를 남깁니다."),
    ("inspect",&["분석","원인","비교","분리","조사","분류","compared","traced"],"입력과 결과를 비교해 차이가 처음 발생한 지점을 찾습니다."),
    ("edit",&["수정","구현","조정","변경","해결","fixed","updated","implemented"],"기존 동작을 유지하면서 원인에 해당하는 부분만 변경합니다."),
    ("build",&["빌드","컴파일","build","built","compil"],"기존 빌드 설정과 캐시로 영향받은 대상을 다시 빌드합니다."),
    ("views",&["모바일","데스크톱","mobile","desktop"],"좁은 화면과 넓은 화면에서 같은 동작과 표시를 대조합니다."),
    ("test",&["테스트","회귀","tests","regression"],"문제가 발생했던 조건과 정상 조건의 회귀 검사를 실행합니다."),
    ("verify",&["검증","통과","확인","verified","passed"],"실제 결과를 예상 결과와 대조하고 완료 근거를 확인합니다."),
];
pub(super) fn instruction(key:&str,preview:bool)->Option<&'static str>{
    if !preview{return ACTIONS.iter().find(|r|r.0==key).map(|r|r.2)}
    match key{
        "fill"=>Some("화면에서 입력란의 용도를 확인하고 테스트 값을 입력한 뒤 반영 여부를 확인합니다."),
        "click"=>Some("다음 동작의 대상과 영향을 확인하고 선택한 뒤 화면 변화를 기다립니다."),
        _=>None,
    }
}
