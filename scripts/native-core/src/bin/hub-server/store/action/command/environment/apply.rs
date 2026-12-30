use super::*;

pub(in crate::store::action::command) fn apply(cmd:&mut Command,cwd:&Path,app:&mut V,settings:V,vars:&V)->Result<(),Fail>{
    let hub=env::current_dir().map_err(|_|unavailable())?;
    let mut values=load(cwd,app,&hub)?;
    let slots=json!({"APP_DIR":cwd,"HUB_DIR":hub});
    if let Some(saved)=app["env"].as_object(){
        values.as_object_mut().unwrap().extend(saved.clone());
    }
    for (k,v) in settings.as_object().ok_or_else(invalid_env)?{
        values[k]=json!(params::expand(text(v),&slots,false)?);
    }
    cmd.env_clear();
    for k in ["SystemRoot","WINDIR","COMSPEC","PATHEXT","PATH","TEMP","TMP","HOME","USERPROFILE",
        "LOCALAPPDATA","APPDATA","ProgramData","ProgramFiles","ProgramFiles(x86)","LANG","LC_ALL"]{
        if let Some(v)=env::var_os(k){cmd.env(k,v);}
    }
    cmd.env("PYTHONUTF8","1").env("PYTHONIOENCODING","utf-8");
    for (k,v) in values.as_object().unwrap(){
        let upper=k.to_ascii_uppercase();
        if !key(k)||!v.is_string()||text(v).contains('\0'){return Err(invalid_env())}
        if !matches!(&*upper,"SYSTEMROOT"|"PATH"|"WINDIR"|"COMSPEC"|"PATHEXT"|"__COMPAT_LAYER")
            &&!upper.starts_with("HUB_")&&!upper.starts_with("CCD_"){
            cmd.env(k,text(v));
        }
    }
    for (k,v) in vars.as_object().unwrap(){
        cmd.env(format!("APP_PARAM_{}",k.to_ascii_uppercase().replace(['.','-'],"_")),text(v));
    }
    cmd.env("HUB_DIR",hub).env("HUB_APP_DIR",cwd).env("HUB_APP_ID",text(&app["id"]));
    // Ephemeral copy only. Mask the merged values before writing any logs.
    app["env"]=values;
    Ok(())
}
