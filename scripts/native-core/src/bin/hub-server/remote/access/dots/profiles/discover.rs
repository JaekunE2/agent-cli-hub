use super::*;
pub(in super::super) fn accounts()->Result<Vec<V>>{
    let user=user()?;
    let d=saved(&file(STORE)?)?;
    let mut list=vec![];
    let mut add=|id:&str,label:&str,p:PathBuf,custom:Option<&V>,need:bool|{
        let Some(path)=p.to_str()else{return};
        if checked(path).is_err()||list.len()>=128||list.iter().any(|a:&V|a["id"]==id||text(&a["codexHome"]).eq_ignore_ascii_case(path)){return}
        let size=plain(&p.join("auth.json")).filter(|m|m.is_file()).map_or(0,|m|m.len());
        if need&&size<=10{return}
        let name=custom.map_or("",|v|text(&v["mcpName"]));
        let mcp=if mcp_name(name){name.into()}else if id=="default"{"chatgpt-dot".to_owned()}else{
            format!("dot-{}",id.chars().filter(|c|c.is_ascii_alphanumeric()||matches!(c,'-'|'_')).take(20).collect::<String>())};
        list.push(json!({"id":id,"label":label,"codexHome":path,"size":size,"hasAuth":size>10,"mcpName":mcp,
            "defaultDotId":custom.map_or("",|v|text(&v["defaultDotId"])),"isCustom":custom.is_some(),"isDefault":d["defaultProfileId"]==id}));
    };
    for a in rows(&d["profiles"]){add(text(&a["id"]),text(&a["label"]),text(&a["codexHome"]).into(),Some(a),false)}
    for (dir,prefix) in [(user.join(".codex-accounts"),"acc:"),(user.clone(),""),(base()?.join("codex-accounts"),"hub:")]{
        if !files::directory(&dir).unwrap_or(false){continue}
        let Ok(items)=fs::read_dir(dir)else{continue};
        for e in items.flatten().take(1024){
            let n=e.file_name().to_string_lossy().into_owned();
            if prefix.is_empty(){
                let v=n.to_ascii_lowercase();
                if v==".codex-accounts"||!(v.starts_with(".codex-")||v.starts_with(".codex_")){continue}
            }else if n.starts_with("_new-")||matches!(&*n,"skills"|"tmp"|"log"){continue}
            add(&format!("{prefix}{n}"),&n,e.path(),None,!prefix.is_empty());
        }
    }
    add("default","기본 계정 (.codex)",user.join(".codex"),None,false);
    #[cfg(not(test))]
    if let Some(v)=env::var_os("CODEX_HOME"){add("env","환경변수 계정",v.into(),None,false)}
    if d["defaultProfileId"].as_str().unwrap_or("").is_empty()&&!list.is_empty(){
        let i=list.iter().position(|a|a["hasAuth"]==true).unwrap_or(0);
        list[i]["isDefault"]=true.into();
    }
    Ok(list)
}
