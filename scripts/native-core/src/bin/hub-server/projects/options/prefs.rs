use super::*;
const PATH:&str="account-prefs.json";
static LOCK:Mutex<()>=Mutex::new(());
fn change(data:&mut V,v:&V)->Result<bool>{
    let agent=s(&v["agent"]);
    if !matches!(agent,"codex"|"claude"|"agy"){return Err(BAD)}
    if v.get("updateCli").is_some_and(|flag|!flag.is_boolean()){return Err(BAD)}
    let update=v["updateCli"]!=false;
    let mut clean=json!({});
    settings::cli_fields(&mut clean,v,false).ok_or(BAD)?;
    let raw_tier=match v.get("serviceTier"){
        None|Some(V::Null)=>"",
        Some(t)=>{
            let st=t.as_str().ok_or(BAD)?;
            if !matches!(st,""|"default"|"fast"){return Err(BAD)}
            st
        }
    };
    let service_tier=if agent=="codex"{raw_tier}else{""};
    clean["serviceTier"]=json!(service_tier);
    let key=match s(&clean["account"]).trim(){
        ""|"__cli__:claude"=>if agent=="claude"{"default".into()}else{format!("__cli__:{agent}")},
        "agy-cli" if agent=="agy"=>"__cli__:agy".to_owned(),
        k=>k.to_owned()
    };
    if matches!(key.as_str(),"constructor"|"prototype"|"__proto__")||
        key.starts_with("__cli__:")&&key!=format!("__cli__:{agent}"){return Err(BAD)}
    let prev=&data["byAccount"][&key];
    let cli=&data["byCli"][agent];
    let same=|r:&V|r["model"]==clean["model"]&&r["effort"]==clean["effort"]&&
        r["serviceTier"].as_str().unwrap_or("")==service_tier;
    if prev["agent"]==agent&&same(prev)&&(!update||cli["account"]==key&&same(cli)){return Ok(false)}
    let a=prev["updatedAt"].as_u64().unwrap_or(0);
    let c=cli["updatedAt"].as_u64().unwrap_or(0);
    if let Some(e)=v.get("expected"){
        if e["account"]!=a||e["cli"]!=c{return Err((StatusCode::CONFLICT,"다른 화면에서 변경했습니다. 새로고침 후 다시 저장하세요."))}
    }
    let time=(crate::usage::millis() as u64).max(a.max(c).checked_add(1).ok_or(IO)?);
    let mut item=view::pick(&clean,"model effort serviceTier");
    item["updatedAt"]=json!(time);
    let mut entry=item.clone();
    entry["agent"]=json!(agent);
    data["byAccount"][&key]=entry;
    item["account"]=json!(key);
    if update{data["byCli"][agent]=item}
    Ok(true)
}
pub(super) fn read(v:Option<&V>)->Result<V>{
    let _lock=LOCK.lock().map_err(|_|IO)?;
    let file=sessions::disk::File::open(PATH)?;
    let mut data=file.read()?.unwrap_or_else(||json!({}));
    if !data.is_object(){return Err(IO)}
    for key in ["byAccount","byCli"]{
        if data.get(key).is_none(){data[key]=json!({})}
        if !data[key].is_object(){return Err(IO)}
    }
    if let Some(b)=v{if change(&mut data,b)?{file.save(&data)?;}}
    let mut out=json!({"ok":true,"byAccount":{},"byCli":{}});
    for key in ["byAccount","byCli"]{
        for (id,row) in data[key].as_object().ok_or(IO)?{
            if !row.is_object()||matches!(id.as_str(),"__proto__"|"prototype"|"constructor"){continue}
            out[key][id]=view::pick(row,"agent account model effort serviceTier updatedAt");
        }
    }
    Ok(out)
}
