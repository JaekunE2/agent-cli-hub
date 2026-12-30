use super::*;
pub(in crate::git_review) fn parse(raw:&str,remote:bool)->Result<V>{
    let mut result=json!({"ok":true,"nativeGit":true,"branch":"","upstream":"","ahead":0,"behind":0,"commits":[]});
    let (mut staged,mut unstaged,mut untracked)=(vec![],vec![],vec![]);
    let mut records=raw.split_terminator('\0');
    while let Some(line)=records.next(){
        if line.starts_with("# "){header(&mut result,line);continue}
        let kind=line.get(..1).ok_or(FAILED)?;
        let n=match kind{"?"=>2,"1"=>9,"2"=>10,"u"=>11,_=>return Err(FAILED)};
        let fields=line.splitn(n,' ').collect::<Vec<_>>();
        let path=*fields.get(n-1).ok_or(FAILED)?;
        let old=if kind=="2"{records.next().ok_or(FAILED)?}else{""};
        let xy=if kind=="?"{"??"}else{fields[1]};
        let (x,y)=(xy.get(..1).ok_or(FAILED)?,xy.get(1..2).ok_or(FAILED)?);
        if !valid_file(path)||!old.is_empty()&&!valid_file(old){
            if !matches!(x,"."|"?"){result["unsafeIndex"]=json!(true)}
            continue
        }
        let mut row=json!({"path":path});
        if !old.is_empty(){row["from"]=json!(old)}
        if remote&&(!stats::allowed(path)||!stats::allowed(old)){row["protected"]=json!(true)}
        if kind=="?"{row["status"]=json!("?");untracked.push(row);continue}
        if kind=="u"||fields[2].starts_with('S'){
            row["protected"]=json!(true);
            if x!="."{result["unsafeIndex"]=json!(true)}
        }
        if x!="."{
            row["status"]=json!(x);
            row["index"]=json!([fields[4],fields[7]]);
            staged.push(row.clone());
            row.as_object_mut().unwrap().remove("index");
        }
        if y!="."{row["status"]=json!(y);unstaged.push(row)}
    }
    result["staged"]=V::Array(staged);
    result["unstaged"]=V::Array(unstaged);
    result["untracked"]=V::Array(untracked);
    Ok(result)
}
fn header(out:&mut V,line:&str){
    let Some((k,v))=line[2..].split_once(' ')else{return};
    match k{
        "branch.head"=>out["branch"]=json!(if v=="(detached)"{"HEAD"}else{v}),
        "branch.oid" if oid(v)=>out["commits"]=json!([{"hash":v,"short":&v[..7]}]),
        "branch.upstream"=>out["upstream"]=json!(v),
        "branch.ab"=>if let Some((a,b))=v.split_once(" -"){
            out["ahead"]=json!(a.parse::<u64>().unwrap_or(0));
            out["behind"]=json!(b.parse::<u64>().unwrap_or(0))
        }
        _=>{}
    }
}
