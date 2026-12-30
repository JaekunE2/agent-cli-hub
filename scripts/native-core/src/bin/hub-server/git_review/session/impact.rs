use super::*;
use std::collections::BTreeSet;
fn paths(data:&str)->Vec<&str>{data.split_terminator('\0').filter(|s|valid_file(s)).collect()}
pub(super) fn read(root:&str,file:&str)->Result<V>{
    if !file.is_empty()&&!valid_file(file){return Err(INVALID)}
    fn diff(flag:&str)->[&str;4]{["diff","--no-ext-diff","--no-textconv",flag]}
    let raw=git(root,&[&diff("--name-only")[..],&["-z","HEAD","--"]].concat())?;
    let changed=paths(&raw);
    let check=with_code(root,&[&diff("--check")[..],&["HEAD","--"]].concat(),2).ok().map(|lines|{
        lines.lines().filter_map(|line|{
            let (pos,_)=line.split_once(": ")?;
            let (name,n)=pos.rsplit_once(':')?;
            (valid_file(name)&&n.parse::<u64>().is_ok()).then(||pos.to_owned())
        }).take(200).collect::<Vec<_>>()
    });
    let regression=regression::read(root,&changed);
    let files=if file.is_empty(){changed}else{vec![file]};
    let names=files.iter().filter_map(|f|Path::new(f).file_stem()?.to_str())
        .filter(|s|(3..=120).contains(&s.chars().count())&&!s.contains(['\r','\n'])).collect::<BTreeSet<_>>();
    let mut refs=vec![];
    let mut more=names.len()>30;
    let mut found=true;
    if !names.is_empty(){
        let mut args=vec!["grep","--no-textconv","-I","-l","-z","-F","--threads=2"];
        for n in names.iter().take(30){args.extend(["-e",*n])}
        args.push("--");
        if let Ok(lines)=with_code(root,&args,1){
            refs=paths(&lines).into_iter().filter(|p|!files.contains(p)).take(101).map(str::to_owned).collect();
            more|=refs.len()>100;
            refs.truncate(100);
        }else{found=false}
    }
    Ok(json!({"ok":true,"git":true,"files":files,"check":check,"regression":regression,"refs":found.then_some(refs),"more":more}))
}
