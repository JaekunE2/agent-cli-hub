use super::*;

pub(super) fn docs(app:&V)->Result<(Vec<u8>,Vec<u8>),Fail>{
    let (settings,_)=describe::display(app,&V::Null,&V::Null);
    let mut doc=json!({"cwd":"","env":{},"secretRefs":[],"settings":settings,
        "session":{"pinnedSessionId":"","autoMatchCwd":false,"autoPinArtifacts":false},
        "schedule":{"enabled":false}});
    for k in ["id","name","version","description","purpose","usage","type","actions","entryUrl",
        "hubPlugin","healthPath","outputs"]{
        if let Some(v)=app.get(k){doc[k]=v.clone()}
    }
    let url=text(&doc["entryUrl"]);
    if url.contains(['@','?','#']){
        return Err(bad("공유할 앱 주소에서 로그인 정보와 쿼리 문자열을 제거하세요."))
    }
    let mut manifest=serde_json::to_string_pretty(&doc).map_err(|_|invalid())?;
    manifest.push('\n');
    if manifest.len()>128*1024{return Err(bad("전달용 app.json 크기가 128 KiB를 초과합니다."))}
    if crate::redaction::clean(&manifest,"")!=manifest{
        return Err(bad("공유할 앱 설명 또는 명령에서 인증 정보를 제거하세요."))
    }
    let mut readme=format!("# {} ({})\n",text(&app["name"]),text(&app["id"]));
    for (key,label) in [("description","설명"),("usage","사용법"),("purpose","개발 의도")]{
        let s=text(&app[key]);
        if !s.is_empty(){readme.push_str(&format!("\n## {label}\n{s}\n"))}
    }
    readme.push_str("\n## Agent CLI Hub에서 가져오기\n1. ZIP을 새 폴더에 풉니다.\n2. 앱 추가에서 app.json이 있는 폴더를 선택합니다.\n3. 실행 명령과 설치 스크립트를 검토하고 이 PC의 계정과 설정을 입력합니다.\n");
    Ok((manifest.into_bytes(),readme.into_bytes()))
}
