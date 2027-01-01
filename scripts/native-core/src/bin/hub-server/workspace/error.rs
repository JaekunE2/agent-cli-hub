use super::*;
pub fn answer(h:&HeaderMap,out:Result<V>,success:Code)->Reply{
    let why=match out{Ok(v)=>return (success,Json(v)),Err(reason)=>reason};
    let (n,ko,en)=match why{
        "LOCAL_REQUIRED"=>(403,"로컬 허브에서 설정하세요.","Use the local Hub."),
        "INVALID_JSON"=>(400,"JSON 형식을 확인하세요.","Expected JSON."),
        "INVALID_FOLDER"=>(400,"기존 로컬 폴더를 선택하세요.","Select an existing local folder."),
        "INVALID_REVISION"=>(400,"설정 버전을 확인하세요.","Invalid revision."),
        "REVISION_CONFLICT"=>(409,"설정이 바뀌었습니다. 다시 여세요.","Settings changed. Reopen them."),
        "FOLDER_EXISTS"=>(409,"이미 등록된 폴더입니다.","Folder already registered."),
        "FOLDER_NOT_FOUND"=>(404,"등록한 폴더가 없습니다.","Folder not registered."),
        "FOLDER_CHANGED"=>(409,"폴더가 바뀌었습니다. 다시 등록하세요.","Folder changed. Register it again."),
        "GROUP_NOT_FOUND"=>(404,"그룹을 찾을 수 없습니다.","Group not found."),
        "SESSION_NOT_FOUND"=>(404,"세션이 없습니다.","Session not found."),
        "SESSION_READ_ONLY"=>(403,"읽기 전용 세션입니다.","This session is read only."),
        "SESSION_AMBIGUOUS"=>(409,"연결된 터미널을 확인하세요.","Check the linked terminals."),
        "FOLDER_UNTRUSTED"=>(403,"지정한 폴더를 다시 확인하세요.","Check the workspace folders."),
        "FOLDERS_PERMISSION_BYPASS"=>(409,"폴더 설정에는 CLI 기본 권한 검사가 필요합니다.","Normal CLI permissions are required."),
        "FOLDERS_UNSUPPORTED"=>(409,"이 실행 방식은 폴더 설정을 지원하지 않습니다.","This launcher does not support managed folders."),
        "WORKSPACE_MISMATCH"=>(409,"실행 폴더와 기본 폴더가 일치하지 않습니다.","Launch folder does not match the primary folder."),
        "RULE_CHANGED"=>(409,"규칙 파일이 바뀌었습니다. 다시 여세요.","Rules changed. Reload before saving."),
        "RULE_DENIED"=>(403,"이 규칙 파일은 저장할 수 없습니다.","Cannot save this rule file."),
        "RULE_TOO_LARGE"=>(413,"규칙 파일 용량을 줄이세요.","Reduce rule file size."),
        "INPUT_TOO_LARGE"=>(413,"요청 크기를 줄이세요.","Reduce request size."),
        IO=>(503,"폴더 설정을 읽거나 저장할 수 없습니다.","Cannot read or save folder settings."),
        _=>(400,"입력값을 확인하세요.","Check the supplied fields.")
    };
    let english=h.get("accept-language").and_then(|v|v.to_str().ok()).is_some_and(|s|s.to_ascii_lowercase().starts_with("en"));
    (Code::from_u16(n).unwrap(),Json(json!({"ok":false,"error":if english{en}else{ko},"code":why})))
}
