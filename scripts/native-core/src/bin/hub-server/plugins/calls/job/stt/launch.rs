use super::*;
pub(super) fn run(audio:&FsPath,out:&FsPath)->Result<()>{
    let c=&cfg()?["stt"];
    let python=execute::python(c)?;
    let worker=std::env::current_dir().map_err(|_|IO)?.join("plugins/call-digest/stt_faster_whisper.py");
    if !paths::exists(worker.parent().ok_or(BAD)?)?||
        !crate::history::files::plain(&worker).is_some_and(|m|m.is_file()){return Err(IO)}
    let s=|v:&V,default:&str|v.as_str().filter(|s|!s.is_empty()).unwrap_or(default).to_string();
    let mut words=vec!["gpu".into(),"run".into(),"--mem".into(),s(&c["gpu"]["mem"],"6G"),
        "--est".into(),s(&c["gpu"]["est"],"20m"),"--label".into(),"call-stt".into(),"--".into(),
        python.to_string_lossy().into_owned(),"-I".into(),"-B".into(),worker.to_string_lossy().into_owned(),
        audio.to_string_lossy().into_owned(),out.to_string_lossy().into_owned()];
    for (key,default) in [("model","large-v3"),("device","auto"),("language","ko")]{
        let value=s(&c[key],default);
        if value.len()>1024||value.starts_with('-')||value.chars().any(char::is_control){return Err(BAD)}
        words.push(format!("--{key}"));
        words.push(value);
    }
    execute::run(words,None)?;
    Ok(())
}
