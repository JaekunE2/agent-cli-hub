use super::*;

type Prepared=(File,V,Option<(String,Vec<u8>)>);
pub fn input(b:V,create:bool)->Result<Prepared> {
    let (db,mut doc)=if create {
        let id=format!("gemini-{}",crate::schedule_write::new_uuid().map_err(|_|IO)?);
        let db=File::open(Path::new(DIR).join(format!("{id}.json")))?;
        if db.read()?.is_some(){return Err(IO)}
        let account=text(&b["account"]);
        if !account::list()?.iter().any(|a|a["id"]==account){return Err(bad("등록된 Gemini 계정을 선택하세요."))}
        let cwd=if text(&b["cwd"]).is_empty() {
            std::env::var("USERPROFILE").or_else(|_|std::env::var("HOME")).map_err(|_|IO)?
        }else{text(&b["cwd"]).to_owned()};
        let folder=checked::absolute(&cwd).map_err(|_|bad("작업 폴더의 절대 경로를 입력하세요."))?;
        if !checked::directory(&folder).map_err(|_|IO)?{return Err(bad("작업 폴더를 찾을 수 없습니다."))}
        (db,json!({"id":id,"account":account,"model":MODEL,"cwd":folder,"contents":[],
            "group":text(&b["group"]).chars().take(200).collect::<String>()}))
    }else{record::load_doc(text(&b["id"]))?};
    let count=rows(&doc["contents"]).len();
    if !create && b["revision"].as_u64()!=Some(count as u64){return Err((Code::CONFLICT,"대화가 갱신됐습니다."))}
    if let Some(model)=b.get("model"){doc["model"]=model.clone()}
    if !account::valid_model(text(&doc["model"])){return Err(bad("Gemini 모델 ID를 확인하세요."))}
    if b["action"]=="create" {return Ok((db,doc,None))}
    if count>49998 {return Err(IO)}
    let mut message=images::input(&b,text(&doc["cwd"]))?;
    if b["action"]=="dot-send" {message["origin"]=json!("dot")}
    doc["contents"].as_array_mut().ok_or(IO)?.push(message);
    let wire=images::request(&doc)?;
    let key=account::key(text(&doc["account"]))?;
    Ok((db,doc,Some((key,wire))))
}

pub fn persist(db:&File,doc:&V)->Result<()>{
    let id=text(&doc["id"]);
    if serde_json::to_vec(&doc).map_err(|_|IO)?.len()>LIMIT as usize {return Err(IO)}
    db.save(&doc)?;
    let path=Path::new(DIR).join(format!("{id}.json"));
    let mtime=files::plain(&path).and_then(|m|m.modified().ok()).ok_or(IO)?;
    catalog::remember(Source{id:id.to_owned(),agent:"gemini",path,root:Path::new("data").into(),mtime});
    Ok(())
}

pub fn save(db:File,doc:V,create:bool)->Result<V>{
    persist(&db,&doc)?;
    let mut out=record::view_doc(&doc)?;
    if create && crate::sessions::assign_chat(text(&doc["id"]),text(&doc["group"])).is_err(){out["groupError"]=json!(IO.1)}
    Ok(out)
}
