use super::*;

fn allowed(path:&str)->bool{
    !path.is_empty()&&path.len()<=4096&&!path.contains(['\\',':'])&&
        crate::git_review::code_allowed(path)&&path.split('/').all(|part|
            !matches!(&*part.to_ascii_lowercase(),""|"."|".."|".codex"|".claude"|".git"|".hub-worktrees"|".agent-cli-hub"))
}
pub(super) fn parse(s:&str)->Option<Vec<V>>{
    if s.len()>1024*1024||!s.is_empty()&&!s.ends_with('\0'){return None}
    let mut files=Vec::new();
    let mut fields=s.split_terminator('\0');
    let mut size=0;
    while let Some(line)=fields.next(){
        let status=line.get(..2)?;
        if !status.bytes().all(|c|b" MADRCUT?!".contains(&c)){return None}
        let path=line.get(2..)?.strip_prefix(' ')?;
        let from=if status.contains(['R','C']){Some(fields.next()?)}else{None};
        if !allowed(path)||from.is_some_and(|p|!allowed(p)){continue}
        let mut row=json!({"status":status,"path":path});
        if let Some(old)=from{row["previousPath"]=old.into()}
        size+=row.to_string().len();
        if size>16384{break}
        files.push(row);
        if files.len()==30{break}
    }
    Some(files)
}
#[test]
fn both_paths_are_checked_and_names_are_data(){
    let raw="R  new\0old\0R  clean\0.env.local\0 M a/.codex/config.toml\0?? name\ntext\0?? private.key\0";
    let rows=parse(raw).unwrap();
    assert_eq!(rows.len(),2);
    assert_eq!(rows[0],json!({"status":"R ","path":"new","previousPath":"old"}));
    assert!(!json!(rows).to_string().contains('\n'));
    assert_eq!(parse(&"?? a\0".repeat(50)).unwrap().len(),30);
    assert!(parse("R  orphan\0").is_none());
    assert!(parse("?? truncated").is_none());
    assert!(parse("").unwrap().is_empty());
}

