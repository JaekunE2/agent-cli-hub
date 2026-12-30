use super::*;
pub fn resolve(t:&V,p:&V)->V{
    let mut task_text=String::new();
    if yes(&t["projectId"]){
        let task=rows(&p["tasks"]).iter().find(|r|r["id"]==t["taskId"]&&r["version"]==t["version"]);
        if p["id"]!=t["projectId"]||!rows(&p["versions"]).iter().any(|v|v["number"]==t["version"])||
            yes(&t["taskId"])&&task.is_none(){
            return json!({"error":"프로젝트의 버전과 작업을 다시 선택하세요."})
        }
        if !std::path::Path::new(text(&p["cwd"])).is_dir(){
            return json!({"error":"프로젝트 폴더를 확인하세요."})
        }
        if let Some(row)=task.filter(|_|yes(&t["taskId"])){
            let title=if yes(&row["title"]){&row["title"]}else{&row["id"]};
            task_text=format!("[Project: {} v{} / Task: {}]\n{}",text(&p["name"]),text(&t["version"]),
                text(title),text(&row["prompt"])).trim_end().to_owned();
        }
    }
    let mut refs=Vec::new();
    for (i,v) in rows(&t["referenceDirs"]).iter().enumerate(){
        let path=std::path::Path::new(text(v));
        let resolved=std::path::absolute(path).ok().filter(|_|path.is_dir());
        let Some(dir)=resolved.and_then(|p|p.into_os_string().into_string().ok())else{
            return json!({"error":format!("참조 폴더 {} · 경로와 읽기 권한을 확인하세요.",i+1)})
        };
        refs.push(dir);
    }
    json!({"taskText":task_text,"validRefs":refs})
}
