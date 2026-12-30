use super::{*,document::Doc};
fn under(d:&Doc,k:usize,p:usize)->bool{
    let mut v=d.parent(k);
    for _ in 0..128{
        if v==p{return true}
        if v==0||v>=k{return false}
        v=d.parent(v);
    }
    false
}
fn inside<'a>(d:&'a Doc<'_>,k:usize)->impl Iterator<Item=usize>+'a{
    (k+1..d.count).take_while(move|&n|under(d,n,k))
}
fn words(d:&Doc,k:usize,visible:bool)->String{
    let mut value=String::new();
    for n in inside(d,k).filter(|&i|d.tag(i)=="#text"&&(!visible||d.visible(i))){
        if value.len()>4000{break}
        value.push_str(d.text(n));
    }
    value.trim().to_owned()
}
pub fn visible(d:&Doc)->Result<View>{
    let root=(0..d.count).find(|&i|d.tag(i)=="SECTION"&&d.attr(i,"data-tool").is_some()).ok_or(ERROR)?;
    let mut v=View{files:vec![],fields:vec![],hits:vec![],screen:String::new()};
    for i in inside(d,root){
        let tag=d.tag(i);
        let ty=d.attr(i,"type").unwrap_or(tag);
        let node=d.id(i);
        if tag=="INPUT"&&ty=="file"{
            v.files.push(Control{node,details:json!({"accept":d.attr(i,"accept").unwrap_or(""),
                "multiple":d.attr(i,"multiple").is_some()}),options:vec![]});
            continue
        }
        if !d.visible(i){continue}
        if tag=="#text"{
            let s=d.text(i).trim();
            if !s.is_empty()&&v.screen.len()<8000{v.screen.push_str(s);v.screen.push('\n')}
            continue
        }
        let label=words(d,i,true);
        if !label.is_empty()&&v.hits.len()<2000{
            if v.hits.last().is_some_and(|(l,n)|l==&label&&*n==d.id(d.parent(i))){v.hits.pop();}
            v.hits.push((label.clone(),node))
        }
        if matches!(tag,"INPUT"|"TEXTAREA"|"SELECT"|"BUTTON")||tag=="A"&&d.attr(i,"download").is_some(){
            if v.fields.len()>=500{return Err(ERROR)}
            v.fields.push(describe(d,i,v.fields.len(),label))
        }
    }
    Ok(v)
}
include!("describe.rs");
