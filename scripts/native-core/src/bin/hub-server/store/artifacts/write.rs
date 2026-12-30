use super::*;
type Body=Json<V>;
pub async fn add(h:HeaderMap,State(hub):State<Hub>,Json(b):Body)->Reply{apply(h,hub,b,true).await}
pub async fn check(h:HeaderMap,State(hub):State<Hub>,Json(b):Body)->Reply{apply(h,hub,b,false).await}
async fn apply(h:HeaderMap,hub:Hub,b:V,save:bool)->Reply{
    local(&h)?;
    let (key,cwd)=target::resolve(&hub,&b,true).await?;
    spawn_blocking(move||{
        let root=files::absolute(cwd.as_deref().ok_or_else(denied)?).map_err(|_|denied())?;
        let path=metadata::safe(text(&b["path"]).trim().trim_matches('"'))?;
        if !path.starts_with(&root)||root.parent().is_none(){return Err(denied())}
        if !save{
            let (_,mut item)=metadata::inspect(&path)?.ok_or_else(changed)?;
            item["ok"]=json!(true);
            return Ok(Json(item))
        }
        let mut input=b;
        input["path"]=json!(path);
        storage::change(&key,|e|pins::put(e,&key,&input,true)).map(Json)
    }).await.map_err(|_|error())?
}
pub async fn hide(h:HeaderMap,State(hub):State<Hub>,Json(b):Body)->Reply{
    local(&h)?;
    let (key,_)=target::resolve(&hub,&b,false).await?;
    spawn_blocking(move||storage::change(&key,|e|pins::hide(e,text(&b["path"]))).map(Json)).await.map_err(|_|error())?
}
pub async fn open_native(h:HeaderMap,State(hub):State<Hub>,Json(b):Body)->Reply{
    local(&h)?;
    let want=text(&b["path"]).trim().to_owned();
    if want.is_empty(){return Err(fail(Code::BAD_REQUEST,"path required"))}
    let (key,_)=target::resolve(&hub,&b,false).await?;
    let dry=b["dryRun"]==true||std::env::var_os("HUB_ARTIFACT_OPEN_DRYRUN").is_some_and(|v|v=="1");
    spawn_blocking(move||{
        let e=storage::read(&key)?;
        if !visible(&e,&want){return Err(denied())}
        let pinned=rows(&e["pinned"]).iter().any(|p|same(text(&p["path"]),&want));
        if !pinned&&!rows(&read::entries(&key,false)?["items"]).iter().any(|p|same(text(&p["path"]),&want)){return Err(denied())}
        let path=metadata::listed(&key,&want)?;
        if metadata::inspect(&path)?.is_none(){
            return Err(fail(Code::NOT_FOUND,"파일을 찾을 수 없습니다."))
        }
        if !dry{
            #[cfg(windows)]
            let mut cmd={
                use std::os::windows::process::CommandExt;
                let mut c=std::process::Command::new("explorer.exe");
                c.arg(&path).creation_flags(0x0800_0000);
                c
            };
            #[cfg(target_os="macos")]
            let mut cmd={
                let mut c=std::process::Command::new("open");
                c.arg(&path);
                c
            };
            #[cfg(all(not(windows),not(target_os="macos")))]
            let mut cmd={
                let mut c=std::process::Command::new("xdg-open");
                c.arg(&path);
                c
            };
            cmd.stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::null())
                .stderr(std::process::Stdio::null())
                .spawn()
                .map_err(|_|error())?;
        }
        Ok(Json(json!({"ok":true,"path":path})))
    }).await.map_err(|_|error())?
}
pub(in crate::store) async fn attach(term:&V,files:Vec<V>)->Result<V,Fail>{
    let key=target::key(term).ok_or_else(denied)?;
    spawn_blocking(move||storage::change(&key,|entry|{
        let mut saved=Vec::new();
        for file in &files{
            if !pins::put(entry,&key,file,false)?.is_null(){saved.push(file["path"].clone())}
        }
        Ok(V::Array(saved))
    })).await.map_err(|_|error())?
}
