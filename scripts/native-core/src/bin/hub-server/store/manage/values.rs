use super::*;

fn valid(k:&str,v:&V)->bool{
    k.len()<=128&&k.as_bytes().first().is_some_and(|c|c.is_ascii_alphabetic()||*c==b'_')&&
        k.bytes().all(|c|c.is_ascii_alphanumeric()||c==b'_')&&
        v.as_str().is_some_and(|s|s.len()<=8192&&!s.contains(['\n','\r','\0']))
}

pub(super) fn apply(app:&mut V,old:&V,b:&V,import:bool)->Result<(),Fail>{
    let store=old["storeSource"].is_object();
    let mut env=old["env"].as_object().cloned().unwrap_or_default();
    if !import&&!store{
        if let Some(vars)=b["env"].as_object(){
            if vars.len()>128||vars.iter().any(|(k,v)|!valid(k,v)){return Err(bad("환경 변수의 이름과 값을 확인하세요."))}
            env.extend(vars.clone());
        }
    }
    app["env"]=V::Object(env);
    let input=if store&&b["settingValues"].is_null(){&b["env"]}else{&b["settingValues"]};
    // Imports can defer missing required values, never validation of supplied defaults or the URL.
    let settings=if import{manifest::draft(app)?}else{manifest::accept(app,input)?};
    if store{app["env"]=settings}
    else{app["env"].as_object_mut().ok_or_else(invalid)?.extend(settings.as_object().ok_or_else(invalid)?.clone())}
    Ok(())
}
