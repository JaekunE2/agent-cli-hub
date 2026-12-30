use super::*;
mod brief;

pub fn write(dir:&Path,h:&Path,vars:&V,s:&V,b:&V,parents:&[V])->io::Result<()>{
    let r=dir.join("research");
    for d in ["ideas","venue","lit","experiments","analysis","paper","reviews","workers"]{
        fs::create_dir_all(r.join(d))?;
    }
    fs::create_dir(dir.join("code"))?;
    fs::create_dir(dir.join(".claude"))?;
    for f in ["CLAUDE.md",".claude/settings.json"]{
        let src=fs::read_to_string(h.join("template").join(f))?;
        let text=template::render(src.trim_start_matches('\u{feff}'),vars);
        if f.ends_with(".json"){serde_json::from_str::<V>(&text)?;}
        fs::write(dir.join(f),text)?;
    }
    let now=val(&s["created_at"]);
    fs::write(r.join("state.json"),serde_json::to_vec_pretty(s)?)?;
    fs::write(r.join("BRIEF.md"),brief::render(b,now,parents))?;
    fs::write(r.join("JOURNAL.md"),format!("# 연구 저널 (append-only)\n\n- {now} 프로젝트 생성. 다음: P1 아이디어 도출\n"))?;
    for (f,text) in [
        ("PLAN","# 연구 계획\n\n(P1~P4에서 디렉터가 작성·갱신)\n"),
        ("DECISIONS","# 자율 결정·가정 기록\n"),
        ("FAILED","# 실패한 접근 (재시도 금지 목록)\n"),
        ("INBOX","# 사용자 → 디렉터 메시지\n\n대시보드에서 보낸 메시지가 제목 줄 끝에 \"안읽음\" 표시(영문 unread를 괄호로)를 달고 쌓입니다. 처리하면 그 표시를 (read)로 바꾸세요.\n"),
        ("QUESTIONS","# 디렉터 → 사용자 질문/승인 요청\n"),
        ("REPORT","# 진행 보고 (게이트 통과 시 요약)\n\n## 사용자 참고\n(마감·제출 준비 등 알아두면 좋은 것 — 답을 기다리지 않음)\n")
    ]{fs::write(r.join(format!("{f}.md")),text)?}
    fs::write(dir.join(".gitignore"),"*.ckpt\n*.pt\n*.pth\n*.safetensors\ncheckpoints/\ndata/\nwandb/\n__pycache__/\n*.log\nresearch/.harness.log\nresearch/state.json.*.tmp\n")
}

pub fn git(dir:&Path){
    if dir.ancestors().any(|p|p.join(".git").exists())||env::var_os("GIT_DIR").is_some(){return}
    for args in [&["init","-q"][..],&["config","http.sslBackend","schannel"],&["add","-A"],&["commit","-q","-m","init: research project scaffold"]]{
        let mut cmd=std::process::Command::new("git");
        #[cfg(windows)]{
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        if !cmd.current_dir(dir).env_remove("GIT_WORK_TREE").env_remove("GIT_INDEX_FILE")
            .args(args).output().is_ok_and(|r|r.status.success()){break}
    }
}
