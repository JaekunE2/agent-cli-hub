use super::*;
use index::Index;
pub(super) fn file<'a>(view:&'a V,q:&V,undo:bool)->Result<&'a V>{
    let name=text(&q["file"]);
    if !valid_file(name){return Err(INVALID)}
    let paths=if undo{&["staged"][..]}else{&["unstaged","untracked"][..]};
    let row=paths.iter().flat_map(|k|rows(view,k)).find(|r|r["path"]==name).ok_or(CHANGED)?;
    if row["protected"]==true{return Err(DENIED)}
    if !undo&&(!q["expectedFile"].is_string()||row["seal"]!=q["expectedFile"]){return Err(CHANGED)}
    Ok(row)
}
pub(super) fn stage(idx:&Index,view:&V,q:&V,all:bool,undo:bool)->Result<()>{
    let selected=if all{
        rows(view,"unstaged").iter().chain(rows(view,"untracked")).collect::<Vec<_>>()
    }else{vec![file(view,q,undo)?]};
    if selected.is_empty(){return Err(CHANGED)}
    let mut paths=std::collections::BTreeSet::new();
    for item in selected{
        if item["protected"]==true{return Err(DENIED)}
        for key in ["path","from"]{
            let name=text(&item[key]);
            if name.is_empty(){continue}
            if !valid_file(name){return Err(INVALID)}
            paths.insert(name);
        }
    }
    let args=if !undo{vec!["add","-A","--"]}
        else if rows(view,"commits").is_empty(){vec!["rm","--cached","-f","--"]}
        else{vec!["restore","--staged","--"]};
    let mut block=args.clone();
    let mut size=0;
    for name in paths{
        if size+name.len()+3>14000{
            idx.run(&block)?;
            block.truncate(args.len());
            size=0;
        }
        size+=name.len()+3;
        block.push(name);
    }
    idx.run(&block)?;
    Ok(())
}
pub(super) fn complete(index:&Index)->Result<()>{
    index.run(&["diff","--quiet","--no-ext-diff","--no-textconv","--"]).map_err(|_|CHANGED)?;
    let names=index.run(&["diff","--cached","--no-renames","--name-only","-z","--"])?;
    if names.is_empty()||names.split_terminator('\0').any(|n|!valid_file(n)){return Err(CHANGED)}
    Ok(())
}
