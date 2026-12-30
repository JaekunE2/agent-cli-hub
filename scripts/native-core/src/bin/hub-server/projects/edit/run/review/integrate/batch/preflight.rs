use super::*;
use std::thread;

// Read-only Git commands already disable optional index locks. Bound extra workers across previews.
static WORKERS:std::sync::Mutex<()>=std::sync::Mutex::new(());

pub(super) fn inspect(p:&V,tasks:&[&V])->std::result::Result<Vec<V>,Reply>{
    let mut reports=Vec::with_capacity(tasks.len());
    let permit=WORKERS.try_lock();
    for group in tasks.chunks(if permit.is_ok(){3}else{1}){
        thread::scope(|scope|->std::result::Result<(),Reply>{
            let workers=group.iter().skip(1).map(|&task|
                thread::Builder::new().spawn_scoped(scope,move||check::preview(p,task)).ok()
            ).collect::<Vec<_>>();
            let mut page=vec![check::preview(p,group[0])];
            for (task,worker) in group[1..].iter().zip(workers){
                page.push(match worker{
                    Some(handle)=>handle.join().unwrap_or_else(|_|Err(deny(IO))),
                    None=>check::preview(p,task),
                });
            }
            for result in page{reports.push(result?)}
            Ok(())
        })?;
    }
    Ok(reports)
}
