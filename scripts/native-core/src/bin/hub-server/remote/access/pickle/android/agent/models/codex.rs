use super::*;
pub(super) fn ask(d:&V,input:String)->Result<(String,u64,u64)>{
    let resolved=crate::store::link::resolve("codex",json!([])).map_err(|_|MODEL)?;
    let path=Path::new(text(&resolved["cmd"]));
    if !trusted(path)||!path.file_stem().is_some_and(|p|p.eq_ignore_ascii_case("codex")){return Err(MODEL)}
    let dir=tempfile::tempdir().map_err(|_|IO)?;
    let schema=dir.path().join("schema.json");
    let output=dir.path().join("result.json");
    fs::write(&schema,schema::output().to_string()).map_err(|_|IO)?;
    let mut c=Command::new(path);
    ssh::run::isolate(&mut c);
    c.env_remove("SSH_AUTH_SOCK").current_dir(dir.path()).args(["exec","--ephemeral","--skip-git-repo-check",
        "--ignore-user-config","--color","never","-s","read-only","-c","web_search=\"disabled\""]);
    for tool in ["shell_tool","unified_exec","apps","plugins","hooks","multi_agent","browser_use",
        "computer_use","in_app_browser","image_generation","view_image"]{c.args(["--disable",tool]);}
    let model=text(&d["model"]);
    if !model.is_empty(){c.args(["-m",model]);}
    let effort=match text(&d["effort"]){"medium"=>"medium","high"=>"high",_=>"low"};
    c.args(["-c",&format!("model_reasoning_effort=\"{effort}\"")]).arg("--output-schema").arg(schema)
        .arg("-o").arg(&output).arg("-");
    ssh::run::prepared(c,Some(format!("{SYS}\n\n{input}").into_bytes()),90,65536).map_err(|_|MODEL)?;
    let raw=crate::library::files::read(&output,16384).map_err(|_|MODEL)?.ok_or(MODEL)?;
    Ok((String::from_utf8(raw).map_err(|_|MODEL)?,0,0))
}
