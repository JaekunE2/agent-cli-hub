use std::{env,fs,io::Read,path::Path};
fn main(){
    let args:Vec<_>=env::args().collect();
    assert_eq!(args[1],"exec");
    assert!(args.iter().any(|s|s=="--ephemeral"));
    assert!(args.windows(2).any(|w|w==["-s","read-only"]));
    assert!(args.windows(2).any(|w|w==["-m","fixture"]));
    let out=&args[args.iter().position(|s|s=="-o").unwrap()+1];
    let mut input=String::new();
    std::io::stdin().read_to_string(&mut input).unwrap();
    assert!(input.contains("Sample venue"));
    if env::var_os("FAIL_REVIEW").is_some(){std::process::exit(3)}
    let answer=if input.contains("VERDICT_JSON:"){
        let im=&args[args.iter().position(|s|s=="-i").unwrap()+1];
        assert!(Path::new(im).is_file());
        assert!(input.contains("=== page 1 ==="));
        assert!(input.contains("Secret Author"));
        r#"VERDICT_JSON: {"recommendation":"Weak Accept","confidence":4,"major_issues":1,"round":99}"#
    }else{
        assert!(input.contains("PAPER F"));
        assert!(!input.contains("Secret Author"));
        assert!(!input.contains("private@example.org"));
        assert!(!input.contains("Hidden reference"));
        if env::var_os("INVALID_RANKING").is_some(){
            r#"RANKING_JSON: {"ranking":["A","A","B","C","D","F"]}"#
        }else{
            r#"RANKING_JSON: {"ranking":["Paper F","A","B","C","D","E"]}"#
        }
    };
    if let Ok(path)=env::var("CHANGE_PDF"){
        fs::write(path,"changed").unwrap();
    }
    fs::write(out,answer).unwrap();
}
