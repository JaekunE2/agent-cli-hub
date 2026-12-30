use super::*;
#[test]
fn bilingual_rank_ignores_secret_files_and_generated_content(){
    let words=focus::keywords("프로젝트 세션 검증과 병렬 작업");
    let files=["scripts/z.js","accounts/profile.js","vendor/session.js","auth.json","src/session.rs",
        "target/session.js","test/check.rs","src/parallel.js","src/projects.tsx","src/credential.txt",
        "src/.ssh/id_ed25519","data/private.json","scripts/main.rs"];
    let list=files.into_iter().map(String::from).collect::<Vec<_>>();
    let ranked=rank::names(list,&words,&HashSet::new());
    assert_eq!(ranked.len(),6);
    assert_eq!(ranked[0],"src/session.rs");
    assert!(ranked.iter().any(|s|s=="test/check.rs"));
    assert_eq!(ranked.last().unwrap(),"scripts/z.js");
    assert!(!focus::source("../odd.js")&&!focus::source("target/app.js")&&!focus::source("x.sh"));
}
