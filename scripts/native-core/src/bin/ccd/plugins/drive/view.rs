use super::*;

fn show_file(row:&V)->String{
    let size=if row["dir"]==true{"폴더".into()}else{format!("{} B",row["size"].as_u64().unwrap_or(0))};
    let path=row["path"].as_str().unwrap_or(text(&row["name"]));
    format!("{size:>12}  {path}")
}

pub(super) fn show(a:&Args,sub:&str,data:&V){
    let mut out=data;
    let lines=match sub{
        "ls"|"find"=>{
            out=&data["entries"];
            list(out).iter().map(show_file).collect::<Vec<_>>().join("\n")
        }
        "stat"=>show_file(data),
        "info"=>format!("{} · 남은 공간 {} B / {} B",text(&data["root"]),data["free"],data["total"]),
        "jobs"=>list(&data["jobs"]).iter().map(|j|format!("{} {} {}",
            text(&j["job"]["state"]),text(&j["path"]),text(&j["job"]["msg"]))).collect::<Vec<_>>().join("\n"),
        "job-status"=>format!("{} {}",text(&data["job"]["state"]),text(&data["path"])),
        "get"=>text(&data["local"]).to_owned(),
        "rm"=>format!("휴지통 {}",text(&data["trashed"])),
        _=>text(&data["path"]).to_owned()
    };
    let clean:String=lines.chars().filter(|c|!c.is_control()||*c=='\n').collect();
    output(a,out,&clean)
}
