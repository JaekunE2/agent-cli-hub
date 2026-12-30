use super::*;
mod verify;
pub(super) use verify::{proof,move_set};

pub(super) fn run(c:&V,s:&mut V)->Result<()>{
    let dir=reports::folder()?;
    let root=dir.to_str().ok_or(IO)?;
    let mut report=worker::call(c,false,&["scan","--reports",root])?;
    report["at"]=json!(crate::usage::millis());
    s["last"]=report.clone();
    save(s)?;
    if report["safe"]["count"].as_u64().unwrap_or(0)>0{
        let moved=move_set(c,&report["report"],"safe",None)?;
        note(s,format!("안전 항목 {}개를 1단계 휴지통으로 이동했습니다.",moved["moved"]))?;
    }
    if report["confirm"]["count"].as_u64().unwrap_or(0)>0{
        let group=&report["confirm"];
        let path=reports::file(text(&reports::name(&report["report"])),".json")?;
        let hash=proof(&path,"confirm")?;
        let title=format!("{}개 항목을 복구 가능한 휴지통으로 옮길까요?",group["count"]);
        approval::ask(s,c,"cleanup-confirm",title,json!({"report":path,"reportMd":group["reportMd"],
            "brief":group["brief"],"proof":hash}))?;
    }
    let age=worker::call(c,false,&["age"])?;
    for due in rows(&age["purgeDue"]){
        let mut item=due.clone();
        let days=days(&item)?;
        let pv=worker::call(c,false,&["preview","--root",text(&item["root"]),"--days",&days,"--reports",root])?;
        item["reportMd"]=pv["reportMd"].clone();
        item["brief"]=pv["brief"].clone();
        item["proof"]=json!(verify::folders(&item)?);
        let title=format!("{}의 2단계 휴지통 {days}을 완전히 삭제할까요? 되돌릴 수 없습니다.",text(&item["root"]));
        approval::ask(s,c,"cleanup-purge",title,item)?;
    }
    Ok(())
}

pub(super) fn days(v:&V)->Result<String>{
    let days=rows(&v["days"]);
    if days.is_empty()||days.iter().any(|v|chrono::NaiveDate::parse_from_str(text(v),"%Y-%m-%d").is_err()){
        return Err(INVALID)
    }
    Ok(days.iter().map(text).collect::<Vec<_>>().join(","))
}
pub(super) fn purge(c:&V,b:&V)->Result<V>{
    let args=days(b)?;
    if b["proof"]!=verify::folders(b)?{return Err(INVALID)}
    worker::call(c,false,&["purge","--root",text(&b["root"]),"--days",&args])
}
