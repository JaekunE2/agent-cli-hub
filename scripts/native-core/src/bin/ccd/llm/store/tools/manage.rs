use super::*;

pub(in crate::llm) fn run(a:&Args,root:&Path)->Result<()>{
    let dir=root.join("llm-tools");
    let name=a.pos(3);
    let details=match a.pos(2){
        ""|"list"=>return show_all(a,&dir),
        "show"=>{
            let t=Tool::load(&dir,name)?;
            let mut v=t.details();
            v["parameters"]=t.meta["parameters"].clone();
            v["file"]=t.meta["file"].clone();
            if !a.has("json"){
                println!("{}\n--- {} ---\n{}",v,text(&v["file"]),output::clean(&t.code));
                return Ok(())
            }
            v["code"]=json!(t.code);
            v
        }
        "approve"=>{
            Tool::load(&dir,name)?.approve()?;
            json!({"name":name,"approved":true})
        }
        "remove"=>{
            Tool::load(&dir,name)?;
            let moved=format!(".removed-{}-{name}",unique()?);
            fs::rename(dir.join(name),dir.join(&moved)).map_err(|_|BAD)?;
            json!({"name":name,"removed":true,"backup":moved})
        }
        _=>return Err("ccd llm tools [list | show 이름 | approve 이름 | remove 이름]".into())
    };
    print(&details);
    Ok(())
}

fn show_all(a:&Args,dir:&Path)->Result<()>{
    let mut found=vec![];
    if dir.try_exists().map_err(|_|BAD)?{
        directory(dir)?;
        for item in fs::read_dir(dir).map_err(|_|BAD)?.take(500){
            let item=item.map_err(|_|BAD)?;
            if let Ok(tool)=Tool::load(dir,&item.file_name().to_string_lossy()){found.push(tool.details())}
        }
    }
    if a.has("json"){print(&V::Array(found))}
    else if found.is_empty(){println!("등록된 도구가 없습니다.")}
    else{
        for t in found{
            println!("{}  {}  {}",if t["approved"]==true{"승인됨"}else{"승인 대기"},
                text(&t["name"]),output::clean(text(&t["description"])));
        }
    }
    Ok(())
}
