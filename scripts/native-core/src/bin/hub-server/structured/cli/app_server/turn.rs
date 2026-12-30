use super::*;

pub fn run(io:&mut pipe::Pipe,job:&runtime::Job,d:&V,token:&str,thread:&str,prompt:&str,shutdown:&watch::Receiver<bool>)->Result<()> {
    let mut params=json!({"threadId":thread,"input":[{"type":"text","text":prompt}]});
    if !text(&d["effort"]).is_empty() {params["effort"]=d["effort"].clone()}
    let stop=job.cancel();
    if *stop.borrow() || *shutdown.borrow(){return Err(STOP)}
    io.send(json!({"id":3,"method":"turn/start","params":params}))?;
    let mut until=Instant::now()+Duration::from_secs(8);
    let mut turn=String::new();
    let mut output=output::Output::default();
    let mut ending=false;
    while Instant::now()<until {
        if (*stop.borrow() || *shutdown.borrow()) && !ending {
            if !turn.is_empty(){io.send(json!({"id":4,"method":"turn/interrupt",
                "params":{"threadId":thread,"turnId":turn}}))?;}
            until=Instant::now()+Duration::from_secs(5);
            ending=true;
        }
        let Some(m)=io.read(true)? else {continue};
        if m["method"]=="item/tool/requestUserInput" {
            let p=&m["params"];
            let mut answers=json!({});
            if !turn.is_empty() && p["threadId"]==thread && p["turnId"]==turn && !ending {
                for q in rows(&p["questions"]).iter().take(10){
                    let id=text(&q["id"]);
                    if id.is_empty() || id.len()>200 || !answers[id].is_null(){continue}
                    let reply=job.ask(q,token,shutdown)?.into_iter().collect::<Vec<_>>();
                    answers[id]=json!({"answers":reply});
                }
                until=Instant::now()+Duration::from_secs(180);
            }
            io.send(json!({"id":m["id"],"result":{"answers":answers}}))?;
            continue
        }
        if m["id"]==3 && turn.is_empty() {
            turn=text(&m["result"]["turn"]["id"]).to_string();
            if turn.is_empty(){return Err(failure::classify(&m["error"],BROKEN))}
            until=Instant::now()+Duration::from_secs(180);
            ending=false;
            continue
        }
        let p=&m["params"];
        if p["threadId"]!=thread || turn.is_empty() {continue}
        if !p["turnId"].is_null() && p["turnId"]!=turn {continue}
        let stopped=ending||*stop.borrow()||*shutdown.borrow();
        if output.consume(job,&m,token,&turn,stopped)?{return Ok(())}
    }
    Err(BROKEN)
}
