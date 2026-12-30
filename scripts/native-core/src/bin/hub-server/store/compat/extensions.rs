use super::*;

// Existing installations can contain JavaScript-only extensions. Report their
// compatibility without evaluating code or exposing command lines and settings.
pub(crate) fn list(native:&[V])->Vec<V>{
    let builtin=|id:&str|native.iter().any(|v|v["id"]==id);
    let mut rows=std::collections::BTreeMap::new();
    let current=json!({"hubVersion":hub_version(),
        "plugins":native.iter().map(|v|&v["id"]).collect::<Vec<_>>()});
    each(|id,man,local|{
        if builtin(id)&&!local{return}
        let api=man.get("apiVersion").and_then(V::as_u64);
        let compatible=(man.get("apiVersion").is_none()||api==Some(1))&&
            range::unmet(&man["requires"],&current).is_empty();
        let reason=if !compatible{"이 허브의 API 버전 또는 필수 플러그인과 호환되지 않습니다."}
            else if builtin(id){"허브에 포함된 동일 ID의 기능을 사용합니다."}
            else{"이 플러그인에는 호환되는 네이티브 실행 모듈이 없습니다."};
        rows.insert(id.to_string(),json!({"id":id,"name":id,"local":local,
            "enabled":false,"apiVersion":api,"compatible":compatible,
            "cliOnly":man["cli"].is_string()&&!man["server"].is_string(),"error":reason}));
    });
    rows.into_values().collect()
}
