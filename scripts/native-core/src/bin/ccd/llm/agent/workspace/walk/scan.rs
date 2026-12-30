use super::*;
pub(super) fn find(path:&Path,rel:&str,q:&str,budget:&mut usize,hits:&mut Vec<V>,max:usize){
    let Ok(Some(bytes))=store::read(path,(*budget).min(256*1024))else{return};
    *budget-=bytes.len();
    if bytes.contains(&0){return}
    let Ok(s)=std::str::from_utf8(&bytes)else{return};
    for (line,raw) in s.lines().enumerate(){
        if raw.to_lowercase().contains(q){
            hits.push(json!({"path":rel,"line":line+1,"text":raw.chars().take(320).collect::<String>()}));
            if hits.len()>=max{return}
        }
    }
}
