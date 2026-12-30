use super::*;
const WHISPER:&str=include_str!(concat!(env!("CARGO_MANIFEST_DIR"),"/../../hub/plugins/pickle/stt_faster_whisper.py"));
fn exe(s:&str)->Result<PathBuf>{
    let p=checked::absolute(s).map_err(|_|DENY)?;
    if !trusted(&p)||!checked::directory(p.parent().ok_or(DENY)?).unwrap_or(false)||
        cfg!(windows)&&!p.extension().is_some_and(|v|v.eq_ignore_ascii_case("exe")){return Err(DENY)}
    Ok(p)
}
pub(super) fn args(cfg:&V,path:&Path,input:&Path,out:&Path)->Result<Vec<String>>{
    if mode(cfg)=="off"{return Err(DENY)}
    let mut a=["gpu","run","--gpu","local","--mem","6G","--est","15m","--label","pickle-stt","--foreground","--"].map(str::to_owned).to_vec();
    if mode(cfg)=="command"{
        // Only a fixed operator-configured argument list. No shell parsing of uploads.
        let b:Vec<String>=serde_json::from_str(text(&cfg["stt"])).map_err(|_|INVALID)?;
        let executable=exe(b.first().ok_or(INVALID)?)?;
        let name=executable.file_stem().ok_or(INVALID)?.to_string_lossy().to_ascii_lowercase();
        if matches!(&*name,"cmd"|"pwsh"|"powershell"|"bash"|"sh"|"wsl"|"mshta"|"cscript"|"wscript"){return Err(DENY)}
        a.push(executable.to_string_lossy().into_owned());
        for arg in &b[1..]{
            if arg== "-c"||arg.contains(char::is_control){return Err(DENY)}
            a.push(arg.replace("{in}",input.to_str().ok_or(IO)?)
                .replace("{out}",out.to_str().ok_or(IO)?).replace("{file}",path.to_str().ok_or(IO)?));
        }
    }else{
        let preferred=text(&cfg["python"]);
        let p=if matches!(preferred,""|"python"|"python3"){exe(text(&debug_python()))?}else{exe(preferred)?};
        if !p.file_stem().is_some_and(|n|matches!(&*n.to_string_lossy().to_ascii_lowercase(),"python"|"python3"|"py")){return Err(DENY)}
        let lang=text(&cfg["sttLang"]);
        if lang.len()>16||!lang.bytes().all(|x|x==b'-'||x.is_ascii_alphabetic()){return Err(INVALID)}
        a.extend([p.to_str().ok_or(IO)?,"-I","-B","-X","utf8","-c",WHISPER,input.to_str().ok_or(IO)?,out.to_str().ok_or(IO)?,
            "--model","large-v3","--device","auto","--language",lang].map(str::to_owned))
    }
    Ok(a)
}
#[cfg(test)]mod tests;
