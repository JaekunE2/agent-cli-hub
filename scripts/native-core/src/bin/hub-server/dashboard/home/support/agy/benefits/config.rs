use super::*;
mod fields;
static LOCK:Mutex<()>=Mutex::new(());
fn exists(path:&Path)->bool{
    path.parent().is_some_and(|p|files::directory(p)==Ok(true))&&
        crate::history::files::plain(path).is_some_and(|m|m.is_file()&&m.len()>0)
}
pub(super) fn adc(key:&str,row:&V)->Option<PathBuf>{
    let path=if text(&row["adcPath"]).is_empty(){
        env::current_dir().ok()?.join("data/google-profiles").join(key).join("adc.json")
    }else{files::absolute(text(&row["adcPath"])).ok()?};
    (path.extension()?=="json"&&exists(&path)).then_some(path)
}
pub(super) fn view(key:&str,row:&V)->V{
    let profile=env::current_dir().ok().map(|p|p.join("data/google-profiles").join(key));
    let adc=adc(key,row).is_some();
    let colab=adc||profile.is_some_and(|p|exists(&p.join("colab-token.json")));
    let mut result=json!({"email":key,"adcConfigured":adc,"colabConnected":colab,
        "monthlyUsd":fields::amount(&row["monthlyUsd"]).unwrap_or(0.)});
    for k in fields::TEXT{result[k]=json!(fields::value(k,&row[k]).unwrap_or_default())}
    result
}
pub(in super::super) fn save(args:&V)->Result<V>{
    let key=email(text(&args["email"])).ok_or(BAD)?;
    let _guard=LOCK.lock().map_err(|_|IO)?;
    let dir=env::current_dir().map_err(|_|IO)?.join("data");
    files::ensure(&dir).map_err(|_|IO)?;
    let old=files::read(Path::new(CONFIG),2*1024*1024).map_err(|_|IO)?;
    let mut data:V=match &old{
        Some(bytes)=>serde_json::from_slice(bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes)).map_err(|_|IO)?,
        None=>json!({})
    };
    if !data.is_object()||!data[&key].is_null()&&!data[&key].is_object(){return Err(IO)}
    let row=&mut data[&key];
    if row.is_null(){*row=json!({})}
    fields::apply(row,args)?;
    let entry=item(&key,row,&cli());
    write(CONFIG,&data,old.as_deref())?;
    Ok(json!({"ok":true,"config":entry["config"],"benefit":entry}))
}
