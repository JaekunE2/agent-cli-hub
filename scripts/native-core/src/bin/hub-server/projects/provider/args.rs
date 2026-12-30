use super::*;
use std::{fs::File,path::Path};
pub(super) fn build(exe:&V,agent:&str,env:&V,body:&str,schema:&V,cwd:&Path)->Option<Command>{
    let mut cmd=Command::new(exe["cmd"].as_str()?);
    let args=exe["args"].as_array()?;
    // Only fixed arguments pass a batch launcher. No task data is interpolated into a shell.
    if agent!="codex"&&!args.is_empty(){return None}
    for arg in args{cmd.arg(arg.as_str()?);}
    cmd.current_dir(cwd).env_clear();
    for (k,v) in env.as_object()?{
        if !k.starts_with("ACH_"){cmd.env(k,v.as_str()?);}
    }
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut stdin=tempfile::tempfile().ok()?;
    let body=crate::redaction::clean(body,"");
    if body.encode_utf16().count()>24000{return None}
    if agent!="agy"{stdin.write_all(body.as_bytes()).ok()?;stdin.rewind().ok()?;}
    let plan=schema.to_string();
    if agent=="cursor"{
        stdin.seek(std::io::SeekFrom::End(0)).ok()?;
        writeln!(stdin,"\nReturn one JSON object matching this schema. No markdown.\n{plan}").ok()?;
        stdin.rewind().ok()?;
    }
    cmd.stdin(stdin);
    match agent{
        "codex"=>{
            std::fs::write(cwd.join("schema.json"),plan).ok()?;
            cmd.args(["exec","--sandbox","read-only","--skip-git-repo-check","--ephemeral",
                "--output-schema","schema.json","--output-last-message","output.json","-"]).stdout(Stdio::null());
        }
        "claude"=>{
            cmd.args(["--print","--no-session-persistence","--permission-mode","plan","--tools","",
                "--strict-mcp-config","--output-format","json","--json-schema",&plan]);
        }
        "cursor"=>{cmd.args(["--print","--mode","plan","--output-format","json"]);}
        "agy"=>{
            cmd.args(["--mode","plan","--sandbox","--disable-slash-commands","--print",&body,
                "--output-format","json","--json-schema",&plan,"--log-file","agy-plan.log"]);
        }
        _=>return None
    }
    if agent!="codex"{cmd.stdout(File::create(cwd.join("stdout.json")).ok()?);}
    Some(cmd)
}
