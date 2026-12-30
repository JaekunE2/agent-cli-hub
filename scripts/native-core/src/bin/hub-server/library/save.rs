use super::*;
const CONFLICT:&str="문서가 변경되었거나 이동되었습니다. 초안을 복사하고 새로고침하세요.";
pub(super) fn new_id(b:&Value,token:&str)->Result<String,String>{
    let normalized=icu_normalizer::ComposingNormalizerBorrowed::new_nfc().normalize(text(&b["title"]).trim());
    let t=normalized.as_ref();
    let reserved=regex::Regex::new(r"(?i)^(index|schema|log|con|prn|aux|nul|com\d|lpt\d)(\.|$)").unwrap();
    if t.is_empty()||t.encode_utf16().count()>100||t.starts_with('.')||t.ends_with('.')||clean(t,token)!=t||
        t.chars().any(|c|c.is_control()||r#"/\:*?"<>|#[]^"#.contains(c))||reserved.is_match(t){
        return Err("다른 파일 이름을 입력하세요. 특수 문자와 예약어는 사용할 수 없습니다.".into())
    }
    match text(&b["category"]){
        ""=>Ok(format!("{t}.md")),
        dir@("raw"|"concepts"|"entities"|"comparisons"|"queries")=>Ok(format!("{dir}/{t}.md")),
        _=>Err("문서 분류를 확인하세요.".into())
    }
}
pub fn run(c:&config::Config,b:&Value,token:&str)->Output{
    let root=&c.root;
    if ["id","category"].iter().any(|k|!b[*k].is_null()&&!b[*k].is_string()){return Err(BAD.into())}
    let id=text(&b["id"]);
    let new=id.is_empty();
    if b["action"]=="history"{
        return history::list(root,b,token)
    }
    let body=text(&b["text"]);
    if body.trim().is_empty()||body.len()>65536||body.contains('\0'){return Err("본문은 1자 이상 64KiB 이내로 입력하세요.".into())}
    let upload=!b["upload"].is_null();
    if upload&&(!new||b["category"]!="raw")||clean(body,token)!=body{return Err("원본 전송과 인증 정보를 확인하세요.".into())}
    let id=if new{new_id(b,token)?}else{id.to_owned()};
    if !new&&id.to_ascii_lowercase().starts_with("raw/"){return Err("원문은 변경할 수 없습니다. 새 문서로 정리하세요.".into())}
    if c.raw.get("parent").is_none(){files::ensure(&c.data)?;files::ensure(root)?}
    if !files::directory(root)?{return Err("연결된 Hub Wiki 폴더를 찾을 수 없습니다.".into())}
    let scan=scan::collect(root,token)?;
    let file=root.join(&id);
    let mut uploaded;
    let mut body=body;
    if new{
        if scan.pages.len()>=2000||scan.skipped>0||scan.bytes+body.len()>scan::LIMIT{return Err("보관함 크기와 제외된 파일을 확인하세요.".into())}
        files::ensure(file.parent().ok_or(BAD)?)?;
        if upload{
            if file.try_exists().map_err(|_|BAD)?{return Err(CONFLICT.into())}
            let room=(65536-body.len()).min(scan::LIMIT-scan.bytes-body.len());
            let suffix=original::save(root,b,room)?;
            uploaded=body.to_owned();
            uploaded.push_str(&suffix);
            body=&uploaded;
        }
        files::create(&file,body.as_bytes())?;
    }else{
        let p=scan.pages.iter().find(|p|p["id"]==id).ok_or(CONFLICT)?;
        if !p["revision"].is_string()||b["revision"]!=p["revision"]{return Err(CONFLICT.into())}
        history::replace(root,&id,body,&b["revision"],scan.bytes)?;
    }
    let mut result=json!({"ok":true,"id":id});
    if index::record(root,&id,new,body).is_err(){result["warning"]=json!("문서는 저장했지만 색인 또는 변경 기록을 갱신하지 못했습니다.")}
    Ok(result)
}
