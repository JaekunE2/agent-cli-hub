use super::*;
use std::process::Command;
pub(super) fn read()->Option<V>{
    #[cfg(windows)]
    let path=PathBuf::from(env::var_os("SystemRoot")?).join("System32/nvidia-smi.exe");
    #[cfg(not(windows))]
    let path=PathBuf::from("/usr/bin/nvidia-smi");
    if !path.is_absolute()||!crate::history::files::plain(&path)?.is_file(){return None}
    let mut cmd=Command::new(path);
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let output=cmd.args(["--query-gpu=index,name,memory.total,memory.used,utilization.gpu,temperature.gpu","--format=csv,noheader,nounits"]).output().ok()?;
    if !output.status.success(){return None}
    let devices=String::from_utf8_lossy(&output.stdout).lines().filter_map(|line|{
        let parts=line.split(',').map(str::trim).collect::<Vec<_>>();
        let [index,name,total,used,util,temp]=parts.as_slice() else{return None};
        let index=index.parse::<u32>().ok()?;
        Some(json!({"key":format!("local:{index}"),"host":"local","index":index,"name":name,
            "totalMB":total.parse::<u64>().ok(),"usedMB":used.parse::<u64>().ok(),
            "tempC":temp.parse::<i32>().ok(),"util":util.parse::<u32>().ok(),"procs":[]}))
    }).collect::<Vec<_>>();
    (!devices.is_empty()).then_some(V::Array(devices))
}
