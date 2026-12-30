use super::*;
mod command;
pub(super) use command::run;
const OFFLINE:&str="Android 기기가 응답하지 않습니다. USB 연결과 디버깅 승인을 확인하세요.";
const PHONE:&str="선택한 휴대폰의 연결과 승인을 확인하세요.";

fn parse(data:&str)->Vec<V>{
    data.lines().filter_map(|line|{
        let mut fields=line.split_whitespace();
        let id=fields.next()?;
        let state=fields.next()?;
        if id.len()>150||id.starts_with('-')||!id.bytes().all(|c|c.is_ascii_alphanumeric()||b"_.:-".contains(&c))
            ||!matches!(state,"device"|"offline"|"unauthorized"){return None}
        let label=fields.find_map(|s|s.strip_prefix("model:")).map(|s|s.replace('_'," ")).unwrap_or_else(||id.into());
        Some(json!({"id":id,"state":state,"label":label}))
    }).take(256).collect()
}
pub(super) fn list()->Result<Vec<V>>{
    Ok(parse(&String::from_utf8_lossy(&run(&["devices","-l"])?)))
}
fn handset(id:&str)->Result<bool>{
    let bytes=run(&["-s",id,"shell","getprop","ro.build.characteristics"])?;
    let s=String::from_utf8_lossy(&bytes).trim().to_lowercase();
    Ok(!s.is_empty()&&!["watch","tv","automotive","tablet","embedded"].iter().any(|w|s.contains(w)))
}
pub(super) fn phones()->Result<Vec<V>>{
    let mut ready=vec![];
    for row in list()?.into_iter().filter(|r|r["state"]=="device").take(12){
        if handset(row["id"].as_str().ok_or(PHONE)?).unwrap_or(false){ready.push(row)}
    }
    Ok(ready)
}
pub(super) fn authorized(id:&str)->Result<()>{
    if list()?.iter().any(|r|r["id"]==id&&r["state"]=="device"){Ok(())}
    else{Err("디버깅을 승인한 Android 기기를 선택하세요.")}
}
pub(super) fn press(id:&str,key:u16)->Result<()>{
    authorized(id)?;
    if !handset(id)?{return Err(PHONE)}
    run(&["-s",id,"shell","input","keyevent",&key.to_string()])?;
    Ok(())
}
#[test]
fn serial_and_state_are_bounded(){
    let d=parse("List of devices attached\nusb1 device model:Test_Phone\nusb2 unauthorized\nusb-3 offline\nx:y device\n--bad device\nx; device\nusb unknown");
    assert_eq!(d.len(),4);
    assert_eq!(d[0]["label"],"Test Phone")
}
