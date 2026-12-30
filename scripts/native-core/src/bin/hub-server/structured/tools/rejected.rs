use super::*;
pub(super) mod codex;

// Explain unsupported model requests without running commands or persisting their arguments.
pub async fn reject(scope:&Scope,job:&Job,name:&str,args:&V)->Result<String>{
    let deny=|tool:&str,details:&str|job.rejected(tool,"denied",details);
    match name{
        "run_command"|"exec"=>deny(name,"이 대화는 읽기 전용입니다. 요청한 명령을 실행하지 않았습니다.")?,
        "delete_path"=>deny(name,"읽기 전용 대화에서는 파일이나 폴더를 삭제할 수 없습니다.")?,
        "make_dir"|"edit_file"|"write_file"=>deny(name,"읽기 전용 대화입니다. 파일을 변경하지 않았습니다.")?,
        "apply_patch"=>{
            let roots=(!scope.restricted()).then(||scope.roots.clone());
            let raw=text(args).to_owned();
            let message=spawn_blocking(move||patch(&raw,roots)).await.map_err(|_|IO)?;
            deny(name,message.as_deref().unwrap_or("패치의 경로나 변경 문맥을 확인할 수 없어 적용하지 않았습니다."))?;
        }
        "read_vault_skill"=>deny(name,"로컬 LLM에서 사용할 수 있도록 활성화된 Vault 스킬만 읽을 수 있습니다.")?,
        k if k.starts_with("mcp_") || k.ends_with("_mcp_tool")=>deny("mcp","외부 MCP 도구를 호출하지 않았습니다.")?,
        _=>job.rejected("unknown","unavailable","이 대화에서 지원하는 조회 도구를 사용하세요.")?,
    }
    Err(BLOCKED)
}

fn patch(s:&str,roots:Option<Vec<String>>)->Option<String>{
    if s.len()>256000{return None}
    let raw:V=serde_json::from_str(s).ok()?;
    let patch=raw.as_str().or_else(||["patch","diff","input"].iter().find_map(|k|raw[*k].as_str()))?;
    if patch.encode_utf16().count()>64000{return None}
    let converted;
    let patch=if patch.trim_start().starts_with("*** Begin Patch"){
        let mut roots=roots?;
        let cwd=text(&raw["cwd"]);
        if !matches!(cwd,""|"."){
            if let Some(dir)=roots.iter().find(|p|Path::new(p)==Path::new(cwd)){roots=vec![dir.clone()]}
            else{roots=vec![workspace::path::resolve(&roots,cwd).ok()?.0.to_str()?.into()]}
        }
        converted=codex::preview(&roots,patch.trim_start())?;
        &converted
    }else{patch};
    let mut stats=(0,0,0);
    let mut block=false;
    for line in patch.lines(){
        if ["*** Add File: ","*** Update File: ","*** Delete File: ","diff --git "].iter().any(|p|line.starts_with(p)){
            stats.0+=1;
            block=line.starts_with("*** ");
        }else if line.starts_with("@@"){block=true}
        else if block && line.starts_with('+'){stats.1+=1}
        else if block && line.starts_with('-'){stats.2+=1}
    }
    (stats.0>0).then(||format!("요청된 패치 {}개 파일 · +{} −{}줄. 읽기 전용이므로 적용하지 않았습니다.",stats.0,stats.1,stats.2))
}
