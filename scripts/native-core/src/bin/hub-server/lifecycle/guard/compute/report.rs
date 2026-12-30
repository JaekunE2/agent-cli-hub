use std::{collections::HashMap,process::Command};

#[derive(Default)]
pub(super) struct Report{pub pids:HashMap<u32,Option<u64>>,pub present:bool}
fn parse(rows:&str)->Option<Report>{
    let mut report=Report{present:true,..Default::default()};
    for line in rows.lines().map(str::trim).filter(|s|!s.is_empty()){
        let mut cols=line.split(',').map(str::trim);
        let pid=cols.next()?.parse::<u32>().ok().filter(|n|*n>0)?;
        let used=cols.next().and_then(|v|v.parse::<u32>().ok()).map(u64::from);
        // A WDDM driver may omit the memory value. Its PID still protects the job.
        let total=report.pids.entry(pid).or_insert(Some(0));
        *total=total.zip(used).map(|(a,b)|a.saturating_add(b));
    }
    Some(report)
}
pub(super) fn query()->Option<Report>{
    #[cfg(windows)]
    let path=std::path::PathBuf::from(std::env::var_os("SystemRoot")?).join("System32/nvidia-smi.exe");
    #[cfg(not(windows))]
    let path=std::path::PathBuf::from("/usr/bin/nvidia-smi");
    if !path.is_absolute(){return None}
    if !path.try_exists().ok()?{return Some(Report::default())}
    if !crate::history::files::plain(&path)?.is_file(){return None}
    let mut cmd=Command::new(path);
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let out=cmd.args(["--query-compute-apps=pid,used_memory","--format=csv,noheader,nounits"]).output().ok()?;
    if !out.status.success(){return None}
    parse(std::str::from_utf8(&out.stdout).ok()?)
}
#[test]
fn duplicate_devices_and_unreported_gpu_memory(){
    let r=parse("11, 2\r\n 12, [N/A]\n11, 3000\n13").unwrap();
    assert_eq!(r.pids[&11],Some(3002));
    assert_eq!(r.pids[&12],None);
    assert!(r.pids.contains_key(&13));
    assert!(parse("N/A").is_none());
    assert!(parse("").unwrap().pids.is_empty());
}
