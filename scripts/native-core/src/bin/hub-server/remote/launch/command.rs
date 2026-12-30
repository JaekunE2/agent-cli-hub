use super::*;
pub(super) fn start(b:&V)->std::result::Result<V,Reply>{
    let cli=text(&b["kind"]);
    let cwd=text(&b["remoteCwd"]);
    if !matches!(cli,"claude"|"codex")||!registry::validate::dir(cwd)||b["skipPermissions"]==true||
        !text(&b["account"]).is_empty()||b["admin"]==true||
        !b.as_object().is_some_and(|m|m.keys().all(|k|matches!(k.as_str(),
            "kind"|"cwd"|"remoteHost"|"remoteCwd"|"admin"|"account"|"skipPermissions"|"launchId"|"model"|"effort"))){
        return Err(error(BAD))
    }
    let host=text(&b["remoteHost"]);
    let s=server(host).map_err(error)?;
    let dir=resolve(cwd,s["workdir"].as_str().or(s["remoteDir"].as_str()).unwrap_or(""));
    let label=s["name"].as_str().unwrap_or(host);
    let mut meta=json!({"kind":cli,"agent":cli,"title":format!("{cli} · {label}")});
    let args=remote_args(b,&mut meta)?;
    let status=probe::run(host,false).map_err(error)?;
    if status["ok"]!=true{return Err(error((Code::BAD_GATEWAY,"원격 SSH 연결을 확인하세요.")))}
    if text(&status["clis"][cli]).is_empty(){return Err(error((Code::CONFLICT,"먼저 원격 서버에 CLI를 설치하세요.")))}
    if server(host).map_err(error)?!=s{return Err(error(CHANGED))}
    let mut inner=format!("set -eu; {}; ",probe::path(&s));
    let path=ssh::path(&dir);
    inner.push_str(&format!("mkdir -p -- {path} && cd -- {path} && exec {cli}"));
    for a in rows(&args){inner.push(' ');inner.push_str(&ssh::quote(text(a)))}
    let mut name=String::new();
    let script=if text(&status["clis"]["tmux"]).is_empty(){inner}else{
        let random=crate::auth::random().map_err(|_|error(IO))?;
        name=format!("hub-{cli}-{}",&random[..12]);
        format!("{}; exec tmux new-session -s {name} sh -c {}",probe::path(&s),ssh::quote(&inner))
    };
    meta["remoteRun"]=json!({"hostId":host,"hostName":label,"remoteCwd":dir,"cli":cli,
        "tmuxSession":name,"serverIdentity":identity(&s)});
    spec(&s,meta,script)
}
pub(crate) fn resolve(cwd:&str,base:&str)->String{
    let base=if base.is_empty(){"$HOME/hub-workspaces"}else{base};
    if cwd.is_empty()||cwd==base||cwd=="."{return base.to_string()}
    if cwd.starts_with('/')||matches!(cwd,"~"|"$HOME")||cwd.starts_with("~/")||cwd.starts_with("$HOME/"){
        return cwd.into()
    }
    format!("{}/{}",base.trim_end_matches('/'),cwd.trim_start_matches("./"))
}
#[cfg(test)]
mod tests{
    use super::resolve;
    #[test]
    fn resolves_default_and_custom_remote_cwds(){
        assert_eq!(resolve("",""),"$HOME/hub-workspaces");
        assert_eq!(resolve(".",""),"$HOME/hub-workspaces");
        assert_eq!(resolve("proj/a",""),"$HOME/hub-workspaces/proj/a");
        assert_eq!(resolve("./sub",""),"$HOME/hub-workspaces/sub");
        assert_eq!(resolve("/abs/path",""),"/abs/path");
        assert_eq!(resolve("~",""),"~");
        assert_eq!(resolve("~/work",""),"~/work");
        assert_eq!(resolve("$HOME/work",""),"$HOME/work");
        assert_eq!(resolve("","/srv/work"),"/srv/work");
        assert_eq!(resolve(".","/srv/work"),"/srv/work");
        assert_eq!(resolve("proj/a","/srv/work"),"/srv/work/proj/a");
        assert_eq!(resolve("./sub","/srv/work"),"/srv/work/sub");
        assert_eq!(resolve("","/srv/work/"),"/srv/work/");
        assert_eq!(resolve("proj/a","/srv/work/"),"/srv/work/proj/a");
        assert_eq!(resolve("./sub","/srv/work/"),"/srv/work/sub");
        assert_eq!(resolve("/abs/path","/srv/work/"),"/abs/path");
    }
}
