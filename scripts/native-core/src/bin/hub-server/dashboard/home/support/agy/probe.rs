use super::*;
use std::{io::Read,process::{Command,Stdio}};

pub(super) fn run(name:&str,adc:Option<&Path>)->Option<Vec<u8>>{
    let args=match name{
        "agy"=>json!(["--print","/usage","--output-format","json"]),
        "colab" if adc.is_some()=>json!(["--auth=adc","usage"]),
        "gflow"=>json!(["credits","list","--json"]),
        _=>return None
    };
    let spec=crate::store::link::resolve(name,args).ok()?;
    let exe=files::absolute(spec["cmd"].as_str()?).ok()?;
    capture(&exe,spec["args"].clone(),adc)
}
pub(super) fn capture(exe:&Path,args:V,adc:Option<&Path>)->Option<Vec<u8>>{
    let mut cmd=Command::new(exe);
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.env_clear();
    for key in ["SystemRoot","WINDIR","COMSPEC","PATH","PATHEXT","HOME","USERPROFILE","TMP","TEMP",
        "APPDATA","LOCALAPPDATA","ProgramData","ProgramFiles","ProgramFiles(x86)","USERNAME","LANG",
        "HOMEDRIVE","HOMEPATH","USERDOMAIN","HTTP_PROXY","HTTPS_PROXY","NO_PROXY","SSL_CERT_FILE"]{
        if let Some(v)=env::var_os(key){cmd.env(key,v);}
    }
    if let Some(source)=adc{
        cmd.env("GOOGLE_APPLICATION_CREDENTIALS",source);
    }
    let mut child=cmd.args(rows(&args).iter().map(text)).stdin(Stdio::null())
        .stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
    let mut bytes=vec![];
    let n=child.stdout.take()?.take(2*1024*1024+1).read_to_end(&mut bytes);
    if !child.wait().ok()?.success()||n.ok()?>2*1024*1024{return None}
    Some(bytes)
}
pub(super) fn refresh()->Option<()>{
    let old=files::read(Path::new(CACHE),2*1024*1024).ok()?;
    let before=old.as_ref().and_then(|v|serde_json::from_slice::<V>(v).ok());
    if old.is_some()&&before.as_ref().is_none_or(|v|!v.is_object()){return None}
    let bytes=run("agy",None)?;
    let mut report=parse::parse(std::str::from_utf8(&bytes).ok()?)?;
    if report["account"].is_null(){
        report["account"]=json!(before.and_then(|v|email(text(&v["account"]))));
    }
    write(CACHE,&report,old.as_deref()).ok()
}
