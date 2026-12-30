use super::*;

pub(super) fn shortcuts(workspace:&Path,internal:&Path)->Vec<V>{
    let mut items=Vec::new();
    let mut seen=std::collections::HashSet::new();
    let mut add=|path:&Path,label:&str,kind:&str|{
        let key=path.to_string_lossy().to_lowercase();
        if seen.len()<16 && !seen.contains(&key) && (kind=="internal"||files::directory(path)==Ok(true)){
            seen.insert(key);
            items.push(json!({"path":path,"label":label,"kind":kind}));
        }
    };
    add(workspace,"상위 폴더","workspace");
    add(internal,"Agent CLI Hub / projects (내부 폴더)","internal");
    if let Some(projects)=super::super::snapshot(){
        for p in projects.iter().take(12){
            if let Some(path)=p["cwd"].as_str().and_then(|s|files::absolute(s).ok()){
                add(&path,p["name"].as_str().unwrap_or("프로젝트"),"project");
            }
        }
    }
    if let Some(home)=std::env::var_os("USERPROFILE").or_else(||std::env::var_os("HOME")){
        if let Ok(path)=files::absolute(&home.to_string_lossy()){add(&path,"홈 폴더","home")}
    }
    items
}

#[cfg(windows)]
pub(super) fn drives()->Vec<String>{
    let mask=unsafe{windows_sys::Win32::Storage::FileSystem::GetLogicalDrives()};
    (b'C'..=b'Z').filter(|&b|mask&(1<<(b-b'A'))!=0).map(|b|format!("{}:\\",b as char)).collect()
}

#[cfg(not(windows))]
pub(super) fn drives()->Vec<String>{vec!["/".into()]}
