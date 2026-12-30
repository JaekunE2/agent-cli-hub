use super::*;
mod plan;
mod store;
mod source;
static PREVIEW:Mutex<Option<(PathBuf,V)>>=Mutex::new(None);
pub fn run(root:&Path,b:&V,gather:bool,post:bool,token:&str)->R<V>{
    let cli=s(b,"cli");
    if !gather&&!CLIS.contains(&cli){return Err(BAD)}
    let items=plan::list(root,b,gather,token)?;
    if gather{
        let mut preview=PREVIEW.lock().map_err(|_|IO)?;
        if !post{
            *preview=Some((root.to_owned(),json!(items)));
            return Ok(json!({"ok":true,"plan":items}))
        }
        if !preview.take().is_some_and(|(dir,plan)|dir==root&&plan==json!(items)){return Err(STALE)}
    }
    config::init(root)?;
    let mut counts=[0usize;4];
    for row in items{
        if row["action"]=="keep"{continue}
        let name=s(&row,"name");
        let cli=s(&row,"cli");
        let src=Path::new(s(&row,"src"));
        match s(&row,"kind"){
            "skill"=>{store::skill(root,b,cli,src,name,token)?;counts[0]+=1},
            "mcp"=>{store::server(root,b,cli,name,token)?;counts[1]+=1},
            "rule"=>{store::rule_file(root,b,cli,src,name,gather,token)?;counts[2]+=1},
            _=>return Err(BAD)
        }
    }
    if !gather&&b["importHarness"]==true&&store::harness(root,cli,token)?{counts[3]=1}
    if gather{
        let (f,mut m)=object(root.join("manifest.json"))?;
        m["lastGatherAt"]=json!(crate::usage::millis());
        f.save(&m)?;
    }
    let mut out=json!({"ok":true,"addedSkills":counts[0],"addedMcps":counts[1],"addedRules":counts[2],
        "importedSkills":counts[0],"movedSkills":0,"importedMcps":counts[1],"importedRules":counts[2],
        "importedHarness":counts[3]>0});
    if !gather{
        if b["sync"]==true{
            let mut want=json!({"partial":true});
            if counts[1..]==[0,0,0]&&counts[0]>0{want["onlySkills"]=b["skills"].clone()}
            out["report"]=sync::apply(root,"sync",&want,token)?;
        }
        out["cliData"]=inspect::one(root,cli,token)?;
    }
    out["state"]=state::read(root,token)?;
    Ok(out)
}
