use super::*;
use windows_sys::Win32::{Foundation::CloseHandle,System::Threading::*};
pub(super) fn image(pid:u32)->Option<String>{
    let mut path=[0u16;2048];
    let mut n=path.len() as u32;
    let ok=unsafe{
        let h=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,0,pid);
        if h.is_null(){return None}
        let ok=QueryFullProcessImageNameW(h,PROCESS_NAME_WIN32,path.as_mut_ptr(),&mut n);
        CloseHandle(h);ok
    };
    if ok==0{return None}
    Some(String::from_utf16(path.get(..n as usize)?).ok()?.to_lowercase().replace('\\',"/"))
}
// Only match explicitly linked programs. Never attribute a shared interpreter by a substring.
pub(in super::super) fn assign<'a>(groups:&'a V,map:&mut HashMap<&'a str,Vec<u32>>,
    children:&HashMap<u32,Vec<u32>>,names:&HashMap<u32,String>,host:u32){
    let mut paths=HashMap::<String,Option<&str>>::new();
    for g in list(&groups["groups"]){
        let id=text(&g["id"]);
        if !map.contains_key(id){continue}
        for r in list(&g["resources"]){
            if !matches!(text(&r["hostId"]),""|"local")||!matches!(text(&r["role"]),"program"|"server"){continue}
            let path=text(&r["path"]).trim().to_lowercase().replace('\\',"/");
            if !path.ends_with(".exe")||!std::path::Path::new(&path).is_absolute(){continue}
            let slot=paths.entry(path).or_insert(Some(id));
            if *slot!=Some(id){*slot=None}
        }
    }
    if paths.is_empty(){return}
    let mut seen=HashSet::new();
    let mut stack=vec![host,std::process::id()];
    stack.extend(map.values().flatten().copied());
    while let Some(pid)=stack.pop(){
        if seen.insert(pid){stack.extend(children.get(&pid).into_iter().flatten().copied())}
    }
    let executables=paths.keys().filter_map(|p|p.rsplit('/').next()).collect::<HashSet<_>>();
    for (&pid,name) in names{
        if seen.contains(&pid)||!executables.contains(name.to_lowercase().as_str()){continue}
        if let Some(id)=image(pid).and_then(|p|paths.get(&p).copied().flatten()){
            if let Some(entry)=map.get_mut(id){entry.push(pid)}
        }
    }
}
