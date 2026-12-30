const ALIASES:&[(&str,&str)]=&[
    ("폴더","folder workspace"),("스케줄","schedule"),("예약","schedule"),("세션","session"),("터미널","term"),
    ("프로젝트","project"),("작업","task"),("병렬","parallel concurrency"),("병합","merge integration"),
    ("검토","review"),("검증","check test"),("자동","auto"),("설계","plan"),("계획","plan"),
    ("설정","config settings"),("화면","public ui"),("대화","chat"),("알림","notification"),
    ("검색","search filter"),("데스크톱","desktop"),("인증","auth"),("로그인","login"),
    ("계정","account"),("결제","payment"),("파일","file"),("서버","server")];
pub(super) fn keywords(raw:&str)->Vec<String>{
    let lower=raw.to_lowercase();
    let mut out=Vec::new();
    let aliases=ALIASES.iter().filter(|(k,_)|raw.contains(k)).flat_map(|(_,words)|words.split_whitespace());
    for s in aliases.chain(lower.split(|c:char|!c.is_ascii_alphanumeric()&&!('가'..='힣').contains(&c))){
        if s.len()<2||s.len()>48||s.chars().count()<2||s.starts_with(|c:char|c.is_ascii_digit())||
            matches!(s,"the"|"and"|"for"|"with"|"from"|"this"|"please"|"add"|"js"|"ts"|"수정"|"구현"|"해주세요")||
            out.iter().any(|w|w==s){continue}
        out.push(s.to_owned());
        if out.len()==20{break}
    }
    out
}
pub(super) fn safe(s:&str)->bool{
    if s.is_empty()||s.len()>220||s.contains(['\\',':'])||s.chars().any(char::is_control)||!crate::git_review::code_allowed(s){return false}
    let lower=s.to_ascii_lowercase();
    !lower.split('/').any(|part|part.is_empty()||part.starts_with('.')||matches!(part,
        "node_modules"|"vendor"|"target"|"build"|"dist"|"data"|"coverage"|"__pycache__"))&&
        !["token","secret","password","credential","private","auth.","account",".min."].iter().any(|s|lower.contains(s))
}
pub(super) fn source(s:&str)->bool{
    safe(s)&&matches!(s.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str(),
        "js"|"mjs"|"cjs"|"ts"|"tsx"|"jsx"|"vue"|"svelte"|"py"|"java"|"kt"|"cs"|"go"|"rs"|"rb"|"swift"|"php"|"html"|"css"|"sql"|"json"|"toml")
}
