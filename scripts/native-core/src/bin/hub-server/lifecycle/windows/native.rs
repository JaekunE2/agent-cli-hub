use super::*;
use windows_sys::Win32::{Foundation::{HWND,LPARAM},UI::WindowsAndMessaging::*};
mod frame;
pub(super) use frame::shot;
pub(super) fn matches(hwnd:HWND,pid:u32)->bool{
    let mut real=0;
    let mut class=[0;160];
    // SAFETY: checked window handle, output buffers match Win32 size arguments.
    unsafe{
        if hwnd.is_null()||GetWindowThreadProcessId(hwnd,&mut real)==0||real!=pid||IsWindowVisible(hwnd)==0{return false}
        let n=GetClassNameW(hwnd,class.as_mut_ptr(),class.len() as i32);
        if n<=0{return false}
        let c=String::from_utf16_lossy(&class[..n as usize]);
        !owned::protected(&c)&&!matches!(c.as_str(),"#32770"|"ConsoleWindowClass"|"Credential Dialog Xaml Host")
    }
}
pub(super) fn focus(raw:usize,pid:u32)->bool{
    let hwnd=raw as HWND;
    if !matches(hwnd,pid){return false}
    unsafe{
        if IsIconic(hwnd)!=0{ShowWindowAsync(hwnd,SW_RESTORE);}
        SetForegroundWindow(hwnd)!=0
    }
}
struct Context<'a>{kids:&'a HashMap<u32,Child>,rows:Vec<V>}
unsafe extern "system" fn visit(hwnd:HWND,data:LPARAM)->i32{
    // SAFETY: EnumWindows is synchronous and passed our own Context pointer.
    let c=&mut *(data as *mut Context<'_>);
    let mut pid=0;
    GetWindowThreadProcessId(hwnd,&mut pid);
    let Some(k)=c.kids.get(&pid)else{return 1};
    if !matches(hwnd,pid){return 1}
    let mut buf=[0;512];
    let n=GetWindowTextW(hwnd,buf.as_mut_ptr(),buf.len()as i32);
    if n<=0{return 1}
    let title=String::from_utf16_lossy(&buf[..n as usize]);
    if title.trim().is_empty()||owned::protected(&title){return 1}
    c.rows.push(json!({"hwnd":hwnd as usize,"pid":pid,"title":title,"exe":k.exe,
        "linked":true,"closable":false,"minimized":IsIconic(hwnd)!=0}));
    i32::from(c.rows.len()<128)
}
pub(super) fn enumerate(kids:&HashMap<u32,Child>)->Vec<V>{
    let mut c=Context{kids,rows:vec![]};
    if !kids.is_empty(){unsafe{EnumWindows(Some(visit),&mut c as *mut _ as LPARAM);}}
    c.rows
}
