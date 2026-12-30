use super::*;
use std::{io::{self,Seek},fs::File};
pub(crate) fn send(s:&V,script:&str,body:&V,upload:Option<File>,download:bool)->Result<File>{
    let transfer=upload.is_some()||download;
    let timeout=if transfer{3600}else{25};
    registry::validate::server(s)?;
    let (mut cmd,mut data)=if key_only(s){
        let mut c=Command::new(executable()?);
        c.args(args(s,false)?).arg(script);
        (c,vec![])
    }else{python::command(s,script,timeout,true)?};
    serde_json::to_writer(&mut data,body).map_err(|_|BAD)?;
    data.push(b'\n');
    run::isolate(&mut cmd);
    let mut tmp=tempfile::tempfile().map_err(|_|IO)?;
    let mut child=cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null())
        .spawn().map_err(|_|OFFLINE)?;
    let mut output=child.stdout.take().ok_or(OFFLINE)?;
    let mut input=child.stdin.take().ok_or(OFFLINE)?;
    let writer=std::thread::spawn(move||{
        let res=input.write_all(&data);data.fill(0);
        res.ok()?;
        if let Some(mut src)=upload{io::copy(&mut src,&mut input).ok()?;}
        Some(())
    });
    let reader=std::thread::spawn(move||{
        let limit=if download{16u64<<30}else{65536};
        let n=io::copy(&mut (&mut output).take(limit+1),&mut tmp).ok()?;
        if n>limit{return None}
        tmp.rewind().ok()?;
        Some(tmp)
    });
    let deadline=Instant::now()+Duration::from_secs(timeout+10);
    let good=loop{
        if let Some(status)=child.try_wait().map_err(|_|OFFLINE)?{break status.success()}
        if Instant::now()>deadline{
            // This handle owns only the SSH transport, never the detached remote job.
            let _=child.kill();let _=child.wait();
            break false
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    writer.join().ok().flatten().ok_or(OFFLINE)?;
    let file=reader.join().ok().flatten().ok_or(OFFLINE)?;
    if !good{return Err(OFFLINE)}
    Ok(file)
}
