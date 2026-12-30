use super::*;
#[cfg(windows)]
pub(super) fn status()->Result<V>{
    let (total,used)=crate::sessions::metrics::memory().ok_or(INVALID)?;
    let gb=(total-used) as f64/1073741824.0;
    let minutes=unsafe{windows_sys::Win32::System::SystemInformation::GetTickCount64()}/60000;
    Ok(json!({"ok":true,"message":format!("사용 가능 메모리 {gb:.1} GB · 가동 {minutes}분")}))
}
#[cfg(windows)]
pub(super) fn press(vk:u16)->Result<()>{
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::*;
    if !matches!(vk,173..=177|179){return Err(INVALID)}
    let events=[0,KEYEVENTF_KEYUP].map(|flags|INPUT{
        r#type:INPUT_KEYBOARD,Anonymous:INPUT_0{ki:KEYBDINPUT{wVk:vk,dwFlags:flags,..Default::default()}}
    });
    // Send a complete pair of media keys. Never forward caller-provided scan codes.
    let n=unsafe{SendInput(2,events.as_ptr(),std::mem::size_of::<INPUT>() as i32)};
    if n==2{Ok(())}else{Err("PC 미디어 키를 전달하지 못했습니다.")}
}
#[cfg(not(windows))]pub(super) fn status()->Result<V>{Err(INVALID)}
#[cfg(not(windows))]pub(super) fn press(_:u16)->Result<()>{Err(INVALID)}
