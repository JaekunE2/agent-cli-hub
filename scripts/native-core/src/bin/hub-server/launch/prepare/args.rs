use super::*;
#[cfg(test)]mod tests;
#[path="../../../../agy.rs"] mod agy;
pub(super) fn cli(b:&V,sid:&mut String,m:&mut V)->ResultV{
    let agent=text(&b["kind"]);
    let model=text(&b["model"]);
    let effort=text(&b["effort"]);
    if model.len()>160||model.starts_with('-')||!model.bytes().all(|c|c.is_ascii_alphanumeric()||b"._:/+-[]".contains(&c))||
        !(agent=="codex"&&effort=="persistent")&&!matches!(effort,""|"minimal"|"low"|"medium"|"high"|"xhigh"|"max"|"ultra"){return Err(invalid())}
    if agent=="cursor"{
        if !sid.is_empty()||b["fork"]==true{return Err(invalid())}
        if b["readOnly"]==true{return Err(error("READ_ONLY_UNAVAILABLE","읽기 전용 작업은 Codex 또는 Claude를 선택하세요."))}
        return Ok(json!([]))
    }
    let (model,effort)=if agent=="agy"{agy::resolve(model,effort)}else{(model.to_owned(),effort.to_owned())};
    let mut args=Vec::new();
    if agent=="claude"{
        if !sid.is_empty(){args.extend([json!("--resume"),json!(sid)])}
        if b["fork"]==true{args.push(json!("--fork-session"))}
        if sid.is_empty()||b["fork"]==true{
            *sid=crate::schedule_write::new_uuid().map_err(|_|invalid())?;
            m["newTranscriptId"]=json!(sid);
            args.extend([json!("--session-id"),json!(sid)])
        }
    }
    if b["readOnly"]==true{
        let flags:&[&str]=match agent{
            "codex"=>&["--sandbox","read-only","-a","never"],
            "claude"=>&["--permission-mode","plan","--tools","Read,Grep,Glob","--strict-mcp-config"],
            _=>return Err(error("READ_ONLY_UNAVAILABLE","읽기 전용 작업은 Codex 또는 Claude를 선택하세요."))
        };
        args.extend(flags.iter().map(|s|json!(s)));
    }else if b["skipPermissions"]==true{
        m["skipPermissions"]=json!(true);
        args.push(json!(if agent=="codex"{"--dangerously-bypass-approvals-and-sandbox"}else{"--dangerously-skip-permissions"}));
    }
    if !model.is_empty(){
        args.extend([json!(if agent=="codex"{"-m"}else{"--model"}),json!(model)]);
        m["model"]=json!(model);
    }
    if !effort.is_empty(){
        if agent=="codex"{args.extend([json!("-c"),json!(format!("model_reasoning_effort=\"{effort}\""))])}
        else{args.extend([json!("--effort"),json!(effort)])}
        m["effort"]=json!(effort);
    }
    if let Some(tier @ ("fast"|"default"))=b["serviceTier"].as_str().filter(|_|agent=="codex"){
        args.extend([json!("-c"),json!(format!("service_tier=\"{tier}\""))]);
        m["serviceTier"]=json!(tier);
    }
    if agent!="claude"&&!sid.is_empty(){
        args.extend([json!(match agent{"codex"=>"resume","agy"=>"--conversation",_=>"--resume"}),json!(sid)]);
    }
    Ok(V::Array(args))
}
pub(super) fn resolve_gitbash(fixed:&[&Path],path_env:Option<&std::ffi::OsStr>)->Option<PathBuf>{
    if let Some(p)=fixed.iter().find(|p|p.is_file()){return Some((*p).to_path_buf())}
    if let Some(paths)=path_env{
        for dir in std::env::split_paths(paths).filter(|p|p.is_absolute()){
            let git=dir.join(if cfg!(windows){"git.exe"}else{"git"});
            if !git.is_file(){continue}
            if let Some(bash)=git.parent().and_then(Path::parent).map(|p|p.join("bin").join(if cfg!(windows){"bash.exe"}else{"bash"})){
                if bash.is_file(){return Some(bash)}
            }
        }
    }
    None
}
pub(super) fn parse_ubuntu_distro(bytes:&[u8])->Option<String>{
    let text=if bytes.contains(&0){
        let units:Vec<u16>=bytes.chunks_exact(2).map(|c|u16::from_le_bytes([c[0],c[1]])).collect();
        String::from_utf16_lossy(&units)
    }else{
        String::from_utf8_lossy(bytes).into_owned()
    };
    let names:Vec<&str>=text.strip_prefix('\u{feff}').unwrap_or(&text).lines().map(str::trim).filter(|s|!s.is_empty()).collect();
    if let Some(exact)=names.iter().find(|n|n.eq_ignore_ascii_case("ubuntu")){
        return Some((*exact).to_owned())
    }
    names.into_iter().find(|n|{
        if n.len()<="ubuntu-".len(){return false}
        let (head,tail)=n.split_at("ubuntu-".len());
        head.eq_ignore_ascii_case("ubuntu-")&&!tail.is_empty()&&tail.bytes().all(|b|b.is_ascii_digit()||b==b'.')
    }).map(ToOwned::to_owned)
}
fn list_wsl_ubuntu(wsl:&Path)->Option<String>{
    use std::{io::Read,process::{Command,Stdio},time::{Duration,Instant}};
    let mut cmd=Command::new(wsl);
    cmd.args(["--list","--quiet"]).stdout(Stdio::piped()).stderr(Stdio::null()).stdin(Stdio::null());
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let mut child=cmd.spawn().ok()?;
    let mut stdout=child.stdout.take()?;
    let reader=std::thread::spawn(move||{
        let mut buf=Vec::new();
        let _=stdout.by_ref().take(65536).read_to_end(&mut buf);
        buf
    });
    let deadline=Instant::now()+Duration::from_secs(4);
    let status=loop{
        match child.try_wait(){
            Ok(Some(s))=>break Some(s),
            Ok(None)=>{
                if Instant::now()>=deadline{
                    let _=child.kill();
                    let _=child.wait();
                    break None
                }
                std::thread::sleep(Duration::from_millis(25));
            }
            Err(_)=>break None
        }
    }?;
    let bytes=reader.join().ok()?;
    if !status.success(){return None}
    parse_ubuntu_distro(&bytes)
}
pub(super) fn shell(kind:&str)->ResultV{
    match kind{
        "cmd"=>{
            let dir=std::env::var_os("SystemRoot").ok_or_else(invalid)?;
            let file=Path::new(&dir).join("System32").join("cmd.exe");
            if !file.is_absolute()||!file.is_file(){return Err(invalid())}
            Ok(json!({"cmd":file,"args":["/d"]}))
        }
        "powershell"=>{
            let dir=std::env::var_os("SystemRoot").ok_or_else(invalid)?;
            let file=Path::new(&dir).join("System32").join("WindowsPowerShell/v1.0/powershell.exe");
            if !file.is_absolute()||!file.is_file(){return Err(invalid())}
            Ok(json!({"cmd":file,"args":["-NoLogo"]}))
        }
        "pwsh"=>{
            let fixed=Path::new(r"C:\Program Files\PowerShell\7\pwsh.exe");
            if fixed.is_file(){return Ok(json!({"cmd":fixed,"args":["-NoLogo"]}))}
            crate::store::link::resolve(kind,json!(["-NoLogo"]))
                .map_err(|_|error("CLI_NOT_FOUND","PowerShell 7 실행 파일(pwsh.exe)을 찾을 수 없습니다."))
        }
        "gitbash"=>{
            let fixed=[Path::new(r"C:\Program Files\Git\bin\bash.exe"),Path::new(r"C:\Program Files (x86)\Git\bin\bash.exe")];
            let bash=resolve_gitbash(&fixed,std::env::var_os("PATH").as_deref())
                .ok_or_else(||error("CLI_NOT_FOUND","Git Bash 실행 파일을 찾을 수 없습니다."))?;
            Ok(json!({"cmd":bash,"args":["--login","-i"]}))
        }
        "ubuntu"=>{
            let dir=std::env::var_os("SystemRoot").ok_or_else(||error("CLI_NOT_FOUND","설치된 Ubuntu WSL 배포판을 찾을 수 없습니다."))?;
            let wsl=Path::new(&dir).join("System32").join("wsl.exe");
            if !wsl.is_absolute()||!wsl.is_file(){
                return Err(error("CLI_NOT_FOUND","설치된 Ubuntu WSL 배포판을 찾을 수 없습니다."))
            }
            let distro=list_wsl_ubuntu(&wsl)
                .ok_or_else(||error("CLI_NOT_FOUND","설치된 Ubuntu WSL 배포판을 찾을 수 없습니다."))?;
            Ok(json!({"cmd":wsl,"args":["--distribution",distro]}))
        }
        _=>Err(invalid())
    }
}
