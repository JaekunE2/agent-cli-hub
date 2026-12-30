use super::*;
fn relative(path:&str)->bool{
    let rel=path.replace('\\',"/");
    !rel.is_empty()&&!rel.contains(':')&&!rel.chars().any(char::is_control)&&
        !rel.split('/').any(|name|matches!(name,""|"."|".."))&&crate::git_review::code_allowed(&rel)
}
pub(super) fn filter(v:&mut V,token:&str,remote:bool){
    match v{
        V::Array(list)=>for n in list{filter(n,token,remote)},
        V::Object(obj)=>{
            if remote{
                obj.retain(|k,_|!matches!(k.as_str(),"root"|"cwd"|"previewCwd"|"workspace"|"worktreePath"|"env"|"original"|"account"));
                if let Some(path)=obj.get_mut("path").filter(|p|!relative(text(p))){
                    *path=json!("[비공개]");
                }
            }
            for value in obj.values_mut(){filter(value,token,remote)}
        }
        V::String(s) if !remote=>{if !token.is_empty()&&s.contains(token){*s=crate::redaction::clean(s,token)}}
        V::String(_)=>{crate::library::remote::redact(v,token);}
        _=>{}
    }
}
