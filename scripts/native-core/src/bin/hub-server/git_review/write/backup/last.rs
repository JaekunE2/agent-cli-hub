use super::*;
use std::collections::BTreeSet;

pub(in crate::git_review) fn read(d:&str,s:&scope::Scope,q:&V,terms:&[V])->Result<V>{
    let mut out=json!({"ok":true,"root":s.label(d),"hasTurnCheckpoint":false,"checkpoint":null,"files":[]});
    let owner=s.owner.split('@').next().unwrap_or("");
    let term=text(&q["termId"]);
    if !owner.is_empty()&&!term.is_empty()&&term!=owner{return Err(DENIED)}
    let term=if owner.is_empty(){term}else{owner};
    let bound=terms.iter().find(|t|target::eligible(t)&&t["id"]==term&&
        (s.owner.is_empty()||target::key(t)==s.owner));
    if !term.is_empty()&&bound.is_none(){return Ok(out)}
    let sid=bound.map_or("",|t|text(&t["sessionId"]));
    let branch=git(d,&["branch","--show-current"])?;
    let branch=if branch.trim().is_empty(){"HEAD"}else{branch.trim()};
    let found=catalog::list(d)?.into_iter().find(|c|{
        if c["source"]!="turn"||text(&c["termId"])!=term{return false}
        let saved=text(&c["sessionId"]);
        if let Some(t)=bound{
            if let Some(start)=number(&c["termStartedAt"]){
                if number(&t["startedAt"])!=Some(start){return false}
            }else if saved.is_empty(){return false}
        }
        (saved.is_empty()||saved==sid)&&
        (c["branch"].is_null()||c["branch"]==branch.trim())
    });
    let Some(c)=found else{return Ok(out)};
    let Ok(tree)=catalog::tree(d,&c["id"])else{out["expired"]=json!(true);return Ok(out)};
    out["files"]=json!(changed(d,s,&tree)?);
    out["hasTurnCheckpoint"]=json!(true);
    for key in ["id","label","createdAt","termId","sessionId","msgIndex"]{out["checkpoint"][key]=c[key].clone()}
    Ok(out)
}

pub(in crate::git_review) fn selected(d:&str,s:&scope::Scope,id:&V)->Result<V>{
    if s.remote{return Err(DENIED)}
    Ok(json!(changed(d,s,&catalog::tree(d,id)?)?))
}

fn changed(d:&str,s:&scope::Scope,tree:&str)->Result<BTreeSet<String>>{
    let idx=Index::scratch(d)?;
    idx.run(&["read-tree",&tree])?;
    let mut names=BTreeSet::new();
    let dir=directory(&s.cwd)?;
    let path=Path::new(&dir).strip_prefix(d).map_err(|_|DENIED)?.to_str().ok_or(DENIED)?.replace('\\',"/");
    let scope=if path.is_empty(){"."}else{&path};
    for raw in [
        idx.run(&["diff","--name-only","--no-ext-diff","--no-textconv","--no-renames","-z",&tree,"--",scope])?,
        idx.run(&["ls-files","--others","--exclude-standard","-z","--",scope])?,
        git(d,&["diff","--cached","--name-only","--diff-filter=A","--no-renames","-z",&tree,"--",scope])?
    ]{
        for p in raw.split_terminator('\0'){
            if valid_file(p)&&stats::allowed(p)&&crate::code::snapshot_path(&Path::new(d).join(p))&&!p.chars().any(char::is_control){names.insert(p.to_owned());}
        }
    }
    Ok(names)
}
