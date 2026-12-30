use super::*;
pub(super) fn verify(input:Option<V>,checks:&mut Vec<V>)->V{
    let Some(m)=input else{
        checks.push(check("app.json",false,"저장소 최상위에 app.json이 필요합니다",false));
        return V::Null
    };
    checks.push(check("app.json",true,"",false));
    let id=text(&m["id"]);
    let valid=(2..=48).contains(&id.len())&&id.as_bytes()[0].is_ascii_alphanumeric()&&
        id.bytes().all(|c|c.is_ascii_lowercase()||c.is_ascii_digit()||c==b'-'||c==b'_');
    checks.push(check("앱 ID",valid,id,false));
    let name=text(&m["name"]);
    checks.push(check("이름·설명",!name.is_empty()&&!text(&m["description"]).is_empty(),name,false));
    let kind=match text(&m["type"]){""=>"report",s=>s};
    checks.push(check("유형",matches!(kind,"report"|"url"|"command"),kind,false));
    let ccd=text(&m["requires"]["ccd"]);
    let detail=if ccd.is_empty(){"app.json requires.ccd 필요 (예: \">=1.0.0\")".to_string()}else{format!("CCD {ccd}")};
    checks.push(check("CCD 요구 사항",!ccd.is_empty(),&detail,false));
    checks.push(match settings::validate(&m["settings"]){
        Ok(())=>check("설치 설정",true,&format!("{}개",rows(&m["settings"]).len()),false),
        Err(e)=>check("설치 설정",false,&e,false)
    });
    static PRIVATE:std::sync::LazyLock<regex::Regex>=std::sync::LazyLock::new(||
        regex::Regex::new(r"(?i)[a-z]:(?:\\\\Users\\\\|/Users/)").unwrap());
    checks.push(check("개인 경로 없음",!PRIVATE.is_match(&m.to_string()),"",false));
    let icon=text(&m["store"]["icon"]);
    checks.push(check("아이콘",!icon.is_empty(),if icon.is_empty(){"app.json store.icon 권장"}else{icon},true));
    let mut preview=json!({"version":"","store":{},"settings":[],"hubPlugin":""});
    for k in ["id","name","description","version","type","store","settings","hubPlugin"]{
        if !m[k].is_null(){preview[k]=m[k].clone()}
    }
    preview
}
