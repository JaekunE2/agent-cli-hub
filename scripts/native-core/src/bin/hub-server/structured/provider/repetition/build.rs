use super::*;
mod diagnostic;
#[cfg(test)] mod tests;

fn command(args:&V)->bool {
    let exe=text(&args["command"]).rsplit(['/', '\\']).next().unwrap_or("").to_ascii_lowercase();
    let mut words=args["args"].as_array().into_iter().flatten().map(text);
    let first=words.next().unwrap_or("");
    let next=words.next().unwrap_or("");
    match exe.trim_end_matches(".exe").trim_end_matches(".cmd") {
        "rustc"|"gcc"|"g++"|"clang"|"clang++"|"cl"|"msbuild"|"make"|"nmake"|"ninja"|
        "javac"|"tsc"|"vue-tsc"=>true,
        "cargo"=>matches!(if first.starts_with('+'){next}else{first},"build"|"b"|"check"|"c"|"clippy"),
        "go"=>first=="build",
        "dotnet"=>matches!(first,"build"|"publish"),
        "cmake"=>first=="--build",
        "mvn"=>matches!(first,"compile"|"package"),
        "gradle"|"gradlew"=>matches!(first,"assemble"|"build"),
        "npm"|"pnpm"|"yarn"|"bun"=>{
            let task=if matches!(first,"run"|"run-script"){next}else{first};
            task=="build"||task.starts_with("build:")
        }
        "node"|"nodejs"=>{
            let file=first.replace('\\',"/");
            file.ends_with("typescript/bin/tsc")||file.ends_with("typescript/lib/tsc.js")
        }
        _=>false,
    }
}

pub(super) fn causes(f:&V,v:&V,fallback:&str,token:&str)->Option<Vec<(String,&'static str)>> {
    if !matches!(text(&f["name"]),"run_command"|"execute_command")
        || v["ok"]!=false || v["exitCode"].as_i64()?==0 {return None}
    let args=serde_json::from_str::<V>(text(&f["arguments"])).ok()?;
    if !command(&args){return None}

    let key=|kind:&str,msg:&str|{
        let sig=FailureMender::correlation_key(msg,token);
        crate::schedule::storage::digest(format!("build:{kind}:{sig}").as_bytes())
    };
    // A tool may mirror stderr on stdout and print the same cause for many files.
    let mut groups=Vec::new();
    let lines=text(&v["stderr"]).lines().chain(text(&v["stdout"]).lines());
    for (kind,message) in lines.take(256).filter_map(diagnostic::parse){
        let id=key(kind,&message);
        if !groups.iter().any(|(k,_)|*k==id){
            groups.push((id,kind));
            if groups.len()==8 {break}
        }
    }
    if groups.is_empty(){groups.push((key("build",fallback),"build"));}
    Some(groups)
}
