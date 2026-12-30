use super::*;
pub(super) struct Job{
    pub id:String,pub input:usize,pub paths:Vec<PathBuf>,pub actions:Vec<V>,pub out:Option<PathBuf>
}
pub(super) fn parse(a:&Args)->Step<Job>{
    let id=a.pos(2);
    let tool=catalog::tools().map_err(|_|"Jelly 도구를 확인하세요.")?.into_iter()
        .find(|t|t["id"]==id).ok_or("ccd convert catalog jelly [검색어]")?;
    let input=a.or("input","0").parse::<usize>().map_err(|_|"파일 입력 번호를 확인하세요.")?;
    let max=tool["accepts"]["maxFiles"].as_u64().unwrap_or(40).min(40) as usize;
    if a.words.len()>max+3{return Err("입력 파일이 너무 많습니다.")}
    let mut paths=vec![];
    let mut size=0;
    for name in a.words.iter().skip(3){
        let p=cli::path(name).map_err(|_|"입력 경로를 확인하세요.")?;
        let n=p.metadata().map_err(|_|"파일을 찾을 수 없습니다.")?.len();
        if !installed(&p)||n>33554432-size{return Err("일반 파일 합계 32MB 이하")}
        size+=n;
        paths.push(p);
    }
    let mut raw=a.or("steps","[]").to_string();
    if raw=="-"{
        raw.clear();
        std::io::stdin().take(1048577).read_to_string(&mut raw).map_err(|_|"UTF-8 JSON을 입력하세요.")?;
    }
    if raw.len()>1048576{return Err("단계는 최대 1MB입니다.")}
    let actions:Vec<V>=serde_json::from_str(raw.trim_start_matches('\u{feff}')).map_err(|_|"단계는 JSON 배열로 입력하세요.")?;
    if actions.len()>50{return Err("최대 50단계")}
    let out=if a.has("out"){
        let p=cli::path(a.get("out")).map_err(|_|"출력 경로를 확인하세요.")?;
        if p.extension().is_none()||p.try_exists().unwrap_or(true){return Err("확장자가 있는 새 파일을 지정하세요.")}
        Some(p)
    }else{None};
    for (i,r) in actions.iter().enumerate(){
        if !r.is_array()||!matches!(r[0].as_str(),Some("fill"|"select"|"wait"|"click"|"save"))||
            !(r[1].is_u64()||r[1].is_string())||r[0]=="save"&&i+1!=actions.len(){return Err("처리 단계를 확인하세요.")}
    }
    if out.is_some()!=actions.last().is_some_and(|r|r[0]=="save"){return Err("저장 시 --out과 마지막 save 단계를 함께 지정하세요.")}
    Ok(Job{id:id.into(),paths,input,actions,out})
}
