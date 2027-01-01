use super::*;
pub(super) fn parse(b:&V)->R<V>{
    if ["cli","model","instructions","guide","serverId"].iter().any(|k|b.get(*k).is_some_and(|v|!v.is_string())){return Err(BAD)}
    let guide=s(b,"guide");
    if !guide.is_empty()&&!valid(guide){return Err(BAD)}
    let cli=s(b,"cli");
    let model=s(b,"model").trim();
    let instructions=s(b,"instructions").trim();
    if !matches!(cli,""|"codex"|"claude"|"agy"|"local")||model.starts_with('-')||model.len()>120||
        !model.bytes().all(|c|c.is_ascii_alphanumeric()||b"._:/+-[]".contains(&c))||
        instructions.chars().count()>1500||instructions.contains('\0'){return Err(BAD)}
    let number=|key:&str,default:u64,min:u64,max:u64|match b.get(key){
        None=>Ok(default),Some(n)=>n.as_u64().filter(|v|*v>=min&&*v<=max).ok_or(BAD)
    };
    if [instructions,model].into_iter().any(|v|crate::redaction::clean(v,"")!=v){return Err(BAD)}
    let server=if cli=="local"{s(b,"serverId")}else{""};
    Ok(json!({"serverId":server,"threshold":number("threshold",80,1,100)?,"guide":guide,
        "cli":cli,"model":model,"instructions":instructions,
        "rules":{"lines":number("lines",500,10,5000)?,"files":number("files",20,1,500)?,
            "description":number("description",12,1,200)?}}))
}

#[test]
fn validate(){
    assert_eq!(parse(&json!({})).unwrap()["threshold"],80);
    assert!(parse(&json!({"threshold":101})).is_err());
    assert!(parse(&json!({"guide":"../other"})).is_err());
    assert_eq!(parse(&json!({})).unwrap()["rules"]["lines"],500);
    assert!(parse(&json!({"model":"--bad"})).is_err());
    assert!(parse(&json!({"lines":0})).is_err());
    assert_eq!(parse(&json!({"cli":"codex","files":4})).unwrap()["rules"]["files"],4);
}
