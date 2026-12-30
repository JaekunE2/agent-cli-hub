use super::*;
mod manifest;
pub(super) mod settings;

const MAX:usize=128*1024;
fn check(label:&str,pass:bool,detail:&str,optional:bool)->V{
    json!({"label":label,"pass":pass,"detail":detail,"optional":optional})
}

fn release(v:V,checks:&mut Vec<V>)->V{
    let mut out=V::Null;
    let mut detail="최신 릴리스 없음 — 스토어는 릴리스 ZIP을 설치합니다".to_string();
    if v.is_object(){
        let tag=text(&v["tag_name"]);
        let assets:Vec<_>=rows(&v["assets"]).iter().filter_map(|a|{
            let name=text(&a["name"]);
            name.to_ascii_lowercase().ends_with(".zip").then(||json!({"name":name,"digest":text(&a["digest"])}))
        }).collect();
        let names=assets.iter().map(|a|text(&a["name"])).collect::<Vec<_>>().join(", ");
        detail=format!("{tag}: {}",if names.is_empty(){"ZIP 없음"}else{&names});
        out=json!({"tag":tag,"assets":assets})
    }
    checks.push(check("릴리스 ZIP",!rows(&out["assets"]).is_empty(),&detail,true));
    out
}

pub async fn inspect(h:HeaderMap,Json(b):Json<V>)->Reply{
    local(&h)?;
    let (src,exists,mut raw)=spawn_blocking(move||{
        let source=registry::source(text(&b["repo"])).unwrap_or_default();
        let path=Path::new(text(&source["path"]));
        let ok=path.is_absolute()&&crate::library::files::directory(path).unwrap_or(false);
        let data=if ok{disk::read(&path.join("app.json"),MAX).and_then(|buf|disk::parse(&buf))}else{None};
        (source,ok,data)
    }).await.map_err(|_|unavailable())?;
    let mut checks=vec![];
    let mut latest=V::Null;
    let repo=if let Some(path)=src["path"].as_str(){
        checks.push(check("저장소 접근",exists,path,false));
        path
    }else if let Some(repo)=src["repo"].as_str(){
        let file=format!("https://raw.githubusercontent.com/{repo}/HEAD/app.json");
        let url=format!("https://api.github.com/repos/{repo}/releases/latest");
        let (data,rel)=tokio::join!(feed::fetch(&file,MAX),feed::fetch(&url,1024*1024));
        raw=data;
        checks.push(check("저장소 접근",raw.is_some(),&format!("https://github.com/{repo}"),false));
        latest=release(rel.unwrap_or_default(),&mut checks);
        repo
    }else{
        checks.push(check("저장소 주소",false,"저장소 주소(owner/repository)를 입력하세요",false));
        ""
    };
    let manifest=manifest::verify(raw.filter(V::is_object),&mut checks);
    let valid=checks.iter().all(|c|c["pass"]==true||c["optional"]==true);
    Ok(Json(json!({"repo":repo,"manifest":manifest,"release":latest,"checks":checks,"valid":valid})))
}
