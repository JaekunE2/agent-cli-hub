use super::*;
use crate::sessions::metrics::windows as process;
use windows_sys::Win32::{Foundation::CloseHandle,System::Threading::*};

pub(super) fn protected(value:&str)->bool{
    let name=value.to_ascii_lowercase();
    ["chatgpt","openai","codex","agent-cli-hub","agysvc","antigravity","claude","cursor","mcp",
        "webview","electron","chrom","msedge","firefox","brave","opera","browser","playwright",
        "password","credential","authenticator","secure desktop","원격 데스크톱","비밀번호","암호 입력"]
        .iter().any(|s|name.contains(s))
}
fn name(pid:u32)->Option<String>{
    let mut path=[0u16;2048];
    let mut n=path.len() as u32;
    // SAFETY: query-only handle, UTF-16 path and length are valid until the call returns.
    let ok=unsafe{
        let h=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,0,pid);
        if h.is_null(){return None}
        let ok=QueryFullProcessImageNameW(h,PROCESS_NAME_WIN32,path.as_mut_ptr(),&mut n);
        CloseHandle(h);ok
    };
    if ok==0{return None}
    let value=String::from_utf16(path.get(..n as usize)?).ok()?;
    if protected(&value){return None}
    let exe=value.rsplit('\\').next()?.to_lowercase();
    if exe.starts_with("python")||matches!(exe.as_str(),"node.exe"|"cmd.exe"|"conhost.exe"|"powershell.exe"|
        "pwsh.exe"|"wscript.exe"|"cscript.exe"|"wsl.exe"|"explorer.exe"|"agy.exe"){return None}
    Some(exe)
}
pub(super) fn children(roots:&[(u32,u64)])->HashMap<u32,Child>{
    let mut out=HashMap::new();
    let Some(graph)=process::processes()else{return out};
    for &(root,start) in roots{
        let Some((parent,_))=process::time(root)else{continue};
        if (parent/10000).saturating_sub(11644473600000).abs_diff(start)>10000{continue}
        for &pid in graph.get(&root).into_iter().flatten().take(128){
            let Some((born,_))=process::time(pid)else{continue};
            if born<parent{continue}
            if let Some(exe)=name(pid){
                out.insert(pid,Child{root,start,pid,born,exe});
            }
        }
    }
    out
}
