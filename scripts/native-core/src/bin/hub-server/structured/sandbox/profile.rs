use super::*;
const NAME:Fail=(Code::BAD_REQUEST,"Sandbox 이름을 1~60자로 입력하세요.");
const FOLDER:Fail=(Code::BAD_REQUEST,"공유용 로컬 작업 폴더를 확인하세요.");
pub const MIN:u64=2048;
pub fn memory()->u64{crate::sessions::metrics::memory().map_or(MIN,|r|r.0/1048576).max(MIN)}
pub use crate::history::files::valid;
fn folder(v:&V)->Result<String>{
    let dir=config::folder(v).map_err(|_|FOLDER)?;
    if dir.contains(['%','<','>','"']){return Err(FOLDER)}
    Ok(dir)
}
pub fn details(b:&V,chat:&V,old:&V,max:u64)->Result<V>{
    let name=text(&b["name"]).trim();
    if name.is_empty() || name.encode_utf16().count()>60 || name.chars().any(char::is_control){return Err(NAME)}
    let mem=num(&b["memoryMb"]);
    if !(MIN..=max).contains(&mem){return Err(bad("Sandbox 메모리는 2048 MB 이상, 시스템 메모리 이하여야 합니다."))}
    if b.get("folder").is_some_and(|v|!v.is_string()){return Err(FOLDER)}
    let mut row=json!({"name":name,"memoryMb":mem});
    let path=text(&b["folder"]).trim();
    if !path.is_empty(){row["folder"]=json!(folder(&json!(path))?)}
    else if b["share"]==true{
        row["folder"]=json!(folder(old.get("folder").unwrap_or(&chat["cwd"]))?);
    }
    Ok(row)
}
pub fn xml(p:&V,max:u64)->Result<String>{
    let mem=num(&p["memoryMb"]);
    if !(MIN..=max).contains(&mem){return Err(INVALID)}
    let mut body=format!("<Configuration>\r\n<Networking>Disable</Networking><vGPU>Disable</vGPU>\
        <ProtectedClient>Enable</ProtectedClient><ClipboardRedirection>Disable</ClipboardRedirection>\
        <PrinterRedirection>Disable</PrinterRedirection><MemoryInMB>{mem}</MemoryInMB>\
        <AudioInput>Disable</AudioInput><VideoInput>Disable</VideoInput>");
    if let Some(v)=p.get("folder").filter(|v|!v.is_null()){
        let path=folder(v)?.replace('&',"&amp;");
        body.push_str(&format!("<MappedFolders><MappedFolder><HostFolder>{path}</HostFolder>\
            <SandboxFolder>C:\\HubWorkspace</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder></MappedFolders>"));
    }
    Ok(body+"\r\n</Configuration>\r\n")
}
