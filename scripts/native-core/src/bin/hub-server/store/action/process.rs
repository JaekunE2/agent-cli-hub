use super::*;
use std::{thread,time::Instant};
use output::{Pipe,Tail};
pub(super) fn run(t:&mut Task,mut cmd:Command)->Result<(),Fail>{
    if t.lease.cancelled(){return Ok(())}
    let mut child=cmd.spawn().map_err(|_|bad("앱 실행을 시작하지 못했습니다."))?;
    let mut stdout=Pipe::new(child.stdout.take().unwrap());
    let mut stderr=Pipe::new(child.stderr.take().unwrap());
    let (mut out,mut err)=(Tail::default(),Tail::default());
    let started=Instant::now();
    let mut saved=started;
    let mut dirty=false;
    let status=loop{
        let changed=stdout.pump(&mut out)|stderr.pump(&mut err);
        dirty|=changed;
        if let Ok(Some(code))=child.try_wait(){break code}
        let cancelled=t.lease.cancelled();
        if cancelled||started.elapsed()>=t.timeout{
            // Only the child handle returned by this action. Never target a PID, name or process tree.
            if child.kill().is_ok(){
                t.row["reason"]=json!(if cancelled{"CANCELLED"}else{"TIMEOUT"});
            }
            break child.wait().map_err(|_|bad("앱 종료 상태를 확인할 수 없습니다."))?
        }
        if dirty&&saved.elapsed()>=Duration::from_millis(850){
            t.row["stdout"]=out.value();t.row["stderr"]=err.value();
            let _=journal::save(t);
            saved=Instant::now();dirty=false;
        }
        if !changed{thread::sleep(Duration::from_millis(30))}
    };
    // A detached web server can retain an inherited pipe indefinitely.
    #[cfg(not(windows))]
    thread::sleep(Duration::from_millis(20));
    stdout.pump(&mut out);stderr.pump(&mut err);
    t.row["stdout"]=out.value();t.row["stderr"]=err.value();
    t.row["exitCode"]=json!(status.code());
    if !status.success(){t.row["status"]=json!("error")}
    Ok(())
}
