use super::*;

// Check only registered paths. Do not walk every other app's output tree.
fn dirs(app:&V)->impl Iterator<Item=PathBuf>+'_{
    ["viewDir","dataDir"].into_iter().filter_map(move|key|{
        let base=text(&app["cwd"]);
        let name=text(&app["outputs"][key]).trim();
        if base.is_empty()||name.is_empty(){return None}
        let path=PathBuf::from(base).join(registry::relative(name)?);
        Some(PathBuf::from(path.to_string_lossy().replace('\\',"/").to_lowercase()))
    })
}

pub(super) fn exclusive(store:&V,app:&V)->Result<(),Fail>{
    let runs=disk::snapshot("app-runs.json")?.1;
    let active=&runs[text(&app["id"])];
    if (!active.is_null()&&!active.is_array())||rows(active).iter().any(|r|r["status"]=="running"){
        return Err(fail(Code::CONFLICT,"실행 중인 작업을 확인한 후 산출물을 삭제하세요."))
    }
    let folders:Vec<_>=dirs(app).collect();
    let other=rows(&store["apps"]).iter().filter(|a|a["id"]!=app["id"]);
    if other.flat_map(dirs).any(|d|folders.contains(&d)){
        return Err(fail(Code::CONFLICT,"다른 앱도 사용하는 산출물 폴더입니다. 공유 파일을 보호하기 위해 삭제하지 않았습니다."))
    }
    Ok(())
}
