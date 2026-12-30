use super::*;
pub(super) fn entry(b:&V,id:&str,prev:Option<&V>)->Result<V>{
    let old=prev.unwrap_or(&V::Null);
    let mut row=prev.cloned().unwrap_or_else(||json!({}));
    row.as_object_mut().ok_or(BAD)?.remove("source");
    row["id"]=id.into();
    for k in ["ssh","name","key","python","workdir","remoteExtraPath"]{
        if let Some(value)=b.get(k){row[k]=value.as_str().ok_or(BAD)?.trim().into()}
    }
    if text(&row["name"]).is_empty(){row["name"]=id.into()}
    if text(&row["name"]).chars().count()>60{return Err(BAD)}
    for k in ["remoteCliEnabled","auto","syncVault"]{
        if let Some(value)=b.get(k){row[k]=value.as_bool().ok_or(BAD)?.into()}
    }
    if let Some(n)=b.get("port"){
        let port=if n==""||n.is_null(){22}else{n.as_u64().or_else(||text(n).parse().ok()).ok_or(BAD)?};
        row["port"]=port.into()
    }
    if let Some(v)=b.get("remotePaths"){
        let values=if let Some(s)=v.as_str(){s.lines().collect::<Vec<_>>()}
            else{v.as_array().ok_or(BAD)?.iter().map(|x|x.as_str().ok_or(BAD)).collect::<Result<Vec<_>>>()?};
        let mut paths=Vec::new();
        for s in values.into_iter().map(str::trim).filter(|s|!s.is_empty()){
            if !paths.contains(&s){paths.push(s)}
        }
        if paths.len()>20{return Err(BAD)}
        row["remotePaths"]=json!(paths)
    }
    validate::server(&row)?;
    if b.get("password").is_some_and(|v|!v.is_string())||b.get("clearPassword").is_some_and(|v|!v.is_boolean()){return Err(BAD)}
    let pass=text(&b["password"]);
    let map=row.as_object_mut().ok_or(BAD)?;
    if b["clearPassword"]==true{
        if !pass.is_empty(){return Err(BAD)}
        map.remove("password");map.remove("passwordDpapi");
    }else if !pass.is_empty(){
        if b.get("key").is_none(){map.remove("key");}
        if !text(&row["key"]).is_empty(){return Err(BAD)}
        credentials::save(&mut row,pass)?
    }else if credentials::exists(old)&&(row["ssh"]!=old["ssh"]||
             row["port"].as_u64().unwrap_or(22)!=old["port"].as_u64().unwrap_or(22)){
        return Err((Code::CONFLICT,"SSH 주소나 포트가 변경됐습니다. 비밀번호를 다시 입력하세요."))
    }
    Ok(row)
}
