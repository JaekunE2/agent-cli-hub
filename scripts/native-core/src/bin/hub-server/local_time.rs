#[cfg(windows)]
pub(crate) fn now()->Option<chrono::NaiveDateTime>{
    use windows_sys::Win32::{Foundation::SYSTEMTIME,System::SystemInformation::GetLocalTime};
    let mut time=SYSTEMTIME::default();
    unsafe{GetLocalTime(&mut time)};
    let date=chrono::NaiveDate::from_ymd_opt(time.wYear.into(),time.wMonth.into(),time.wDay.into())?;
    date.and_hms_opt(time.wHour.into(),time.wMinute.into(),time.wSecond.into())
}
#[cfg(not(windows))]
pub(crate) fn now()->Option<chrono::NaiveDateTime>{Some(chrono::Utc::now().naive_utc())}
pub(crate) fn offset()->Option<i64>{
    let local=now()?;
    Some(((chrono::Utc::now().naive_utc()-local).num_seconds()+30).div_euclid(60))
}
