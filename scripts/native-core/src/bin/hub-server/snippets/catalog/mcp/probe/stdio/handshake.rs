use super::*;
use std::{io::{BufRead,BufReader,Read,Write},sync::mpsc,time::Duration};

pub(super) fn run(child:&mut std::process::Child)->Option<()>{
    let out=child.stdout.take()?;
    let mut input=child.stdin.take()?;
    let (tx,rx)=mpsc::channel();
    std::thread::spawn(move||{
        let mut lines=BufReader::new(out.take(65537));
        let mut line=String::new();
        let mut total=0;
        while let Ok(n)=lines.read_line(&mut line){
            total+=n;
            if n==0||total>65536{break}
            let Ok(m)=serde_json::from_str::<V>(&line)else{break};
            if m["id"]==1{
                if wire::accepted(&m){let _=tx.send(());}
                break
            }
            line.clear();
        }
    });
    writeln!(input,"{}",wire::init()).ok()?;
    input.flush().ok()?;
    rx.recv_timeout(Duration::from_secs(9)).ok()?;
    writeln!(input,"{}",wire::ready()).ok()?;
    input.flush().ok()
}
