use super::*;

pub(super) async fn run(c:&Client,a:&Args)->Result<()>{
    let sub=match a.pos(1){""=>"ls",s=>s};
    let date=encode(a.pos(2));
    let n=a.or("n","30").parse::<usize>().unwrap_or(30).clamp(1,366);
    let r=match sub{
        "ls"=>c.get(&format!("/api/calls/days?n={n}")).await?,
        "show" if !date.is_empty()=>c.get(&format!("/api/calls/day?date={date}")).await?,
        "run" if !date.is_empty()=>c.post(&format!("/api/calls/run?date={date}"),json!({})).await?,
        "transcript" if !date.is_empty()&&!a.pos(3).is_empty()=>
            c.get(&format!("/api/calls/transcript?date={date}&name={}&json=1",encode(a.pos(3)))).await?,
        _=>return Err("ccd calls ls | show <YYYY-MM-DD> | run <YYYY-MM-DD> | transcript <YYYY-MM-DD> <recording>".into())
    };
    if a.has("json"){print(&r);return Ok(())}
    match sub{
        "ls"=>{
            println!("{} · {} · {}",text(&r["source"]),text(&r["stt"]),r["schedule"].as_str().unwrap_or("수동"));
            for d in list(&r["days"]){
                println!("{} {} {} {}",text(&d["date"]),if d["summary"]==true{"요약"}else{""},
                    text(&d["run"]["status"]),text(&d["run"]["error"]));
            }
        },
        "show"=>{
            for item in list(&r["recordings"]){
                println!("{} {} {} {}",if item["transcript"].is_string(){"✓"}else{"·"},
                    text(&item["meta"]["time"]),text(&item["meta"]["counterpart"]),text(&item["name"]));
            }
            println!("{}",r["summary"].as_str().unwrap_or("아직 요약이 없습니다."));
            if r["run"].is_object(){println!("{} {}",text(&r["run"]["status"]),text(&r["run"]["error"]))}
        },
        "run"=>println!("처리를 시작했습니다. ccd calls show {date}"),
        _=>print!("{}",text(&r["text"]))
    }
    Ok(())
}
