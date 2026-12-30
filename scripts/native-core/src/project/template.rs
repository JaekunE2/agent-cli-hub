use super::*;
use regex::Regex;

pub fn vars(h:&Path,c:&V,node:&str)->io::Result<V>{
    let parent=h.parent().ok_or_else(||err("invalid harness path"))?;
    let ccd=["runtime","dist/native-target/release","dist/native-target/debug"].iter()
        .map(|d|parent.join(d).join("ccd.exe")).find(|p|p.is_file())
        .unwrap_or_else(||parent.join("runtime/ccd.exe"));
    let skills=match val(&c["skills_dir"]){
        ""=>PathBuf::from(env::var_os("USERPROFILE").or_else(||env::var_os("HOME")).unwrap_or_default()).join(".claude/skills"),
        dir=>std::path::absolute(dir)?
    };
    let local=fs::read_to_string(h.join("local-env.md")).unwrap_or_default();
    let local=local.strip_prefix("<!--").and_then(|s|s.split_once("-->")).map_or(local.as_str(),|(_,s)|s).trim();
    let rules=if local.is_empty(){"- (no machine-specific rules: see local-env.md in the harness folder)"}else{local};
    Ok(json!({"HARNESS":h,"HARNESS_FWD":h.to_string_lossy().replace('\\',"/"),
        "CCD":ccd,"NODE":node.replace('\\',"/"),"SKILLS":skills,"LOCAL_ENV":rules}))
}
pub fn render(text:&str,v:&V)->String{
    let mut s=text.to_owned();
    for mode in ["session-start","stop","stop-failure"]{
        let old=format!(r#"\"{{{{NODE}}}}\" \"{{{{HARNESS_FWD}}}}/hooks/{mode}.js\""#);
        let new=format!(r#"\"{{{{HARNESS_FWD}}}}/../runtime/research-hook.exe\" {mode}"#);
        s=s.replace(&old,&new);
    }
    for (old,new) in [("gpt-review","paper-review.exe\" review"),("venue-benchmark","paper-review.exe\" benchmark"),
        ("verify-bib","verify-bib.exe\"")]{
        let flags=if old=="verify-bib"{"--use-system-ca "}else{""};
        s=s.replace(&format!("node {flags}{{{{HARNESS}}}}\\tools\\{old}.js"),&format!("\"{{{{HARNESS_FWD}}}}/../runtime/{new}"));
    }
    s=s.replace("node {{CCD}}",r#""{{CCD}}""#).replace("ccd.js new",r#""{{CCD}}" new"#);
    s=s.replace("{{LOCAL_ENV}}",val(&v["LOCAL_ENV"]));
    let node=val(&v["NODE"]);
    let cmd=if node.contains(' '){format!("\"{node}\"")}else{node.into()};
    let re=Regex::new(r"\bnode ((?:--[\w-]+ )*)(\{\{(?:CCD|HARNESS)\}\})").unwrap();
    let s=re.replace_all(&s,|m:&regex::Captures|format!("{cmd} {}{}",&m[1],&m[2]));
    Regex::new(r"\{\{(\w+)\}\}").unwrap().replace_all(&s,|m:&regex::Captures|{
        v[&m[1]].as_str().unwrap_or(&m[0]).to_string()
    }).into_owned()
}
