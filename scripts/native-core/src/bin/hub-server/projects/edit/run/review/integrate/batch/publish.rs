use super::*;
pub(in super::super) fn commit(dir:&str,v:&V)->Option<String>{
    let tree=tree::compose(dir,v,true)?;
    if v["tree"]!=tree{return None}
    let mut args=vec!["-c","commit.gpgSign=false","commit-tree",&tree,"-p",text(&v["head"])];
    for entry in rows(&v["batch"]){args.extend(["-p",text(&entry["mergeCommit"])])}
    args.extend(["-m","Integrate reviewed project tasks"]);
    let tip=git(dir,&args)?.trim_end().to_owned();
    if !repository::commit(&tip)||git(dir,&["rev-parse",&format!("{tip}^{{tree}}")])?.trim()!=tree{return None}
    Some(tip)
}
