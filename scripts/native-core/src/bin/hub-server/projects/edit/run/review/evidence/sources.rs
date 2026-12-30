use super::*;
use crate::library::files;
use std::path::Path;
pub(in crate::projects::edit::run::review) mod privacy;
pub(in crate::projects::edit::run::review) fn read(t:&V,root:&Path,token:&str)->V{
    let mut out=json!({});
    let mut left=80_000;
    for item in rows(&t["writePaths"]).iter().take(40){
        if left==0{break}
        let Some(name)=item.as_str()else{continue};
        let norm=name.replace('\\',"/");
        if !privacy::allowed(&norm,token){continue}
        let path=root.join(&norm);
        if !path.starts_with(root)||!path.parent().is_some_and(|dir|files::directory(dir).unwrap_or(false)){continue}
        let Ok(Some(bytes))=files::read(&path,left)else{continue};
        let Ok(value)=std::str::from_utf8(&bytes)else{continue};
        if !privacy::safe(value,token){continue}
        left-=bytes.len();
        out[name]=json!(value);
    }
    out
}
