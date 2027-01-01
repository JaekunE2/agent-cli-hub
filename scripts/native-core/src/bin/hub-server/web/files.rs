use super::*;
use std::{fs,path::PathBuf};
pub fn resolve(url:&str)->Option<String>{
    let name=url.strip_prefix('/')?;
    use std::{sync::LazyLock,collections::HashSet};
    static ROUTES:LazyLock<HashSet<&str>>=LazyLock::new(||include_str!("routes.txt").lines().collect());
    if ROUTES.contains(name){return Some(format!("public/{name}"))}
    let file=match url{
        _ if url.starts_with("/plugins/mobile-web/")=>return mobile::asset(url),
        _ if url.starts_with("/plugins/")=>return crate::plugins::asset(url),
        "/"=>return Some("public/index.html".into()),
        "/office.css"=>"@univerjs/preset-sheets-core/lib/index.css",
        "/wiki-purify.js"=>"dompurify/dist/purify.es.mjs",
        "/xterm.js"=>"@xterm/xterm/lib/xterm.js",
        "/xterm.css"=>"@xterm/xterm/css/xterm.css",
        "/addon-unicode11.js"=>"@xterm/addon-unicode11/lib/addon-unicode11.js",
        "/addon-fit.js"=>"@xterm/addon-fit/lib/addon-fit.js",
        "/mermaid.js"=>"mermaid/dist/mermaid.min.js",
        _=>return None
    };
    if PathBuf::from("vendor").is_dir(){return Some(format!("vendor/{name}"))}
    Some(format!("node_modules/{file}"))
}
fn checked(file:&str)->Option<PathBuf>{
    let mut path=PathBuf::new();
    for part in file.split('/'){
        path.push(part);
        let m=fs::symlink_metadata(&path).ok()?;
        #[cfg(windows)]{
            use std::os::windows::fs::MetadataExt;
            if m.file_attributes()&0x400!=0{return None}
        }
        if m.is_symlink()||m.is_file()&&m.len()>16*1024*1024{return None}
    }
    Some(path)
}
pub fn disk(file:&str)->Option<Vec<u8>>{fs::read(checked(file)?).ok()}
fn stamp(file:&str)->Option<(std::time::SystemTime,u64)>{
    let s=fs::symlink_metadata(checked(file)?).ok()?;
    Some((s.modified().ok()?,s.len()))
}
pub(super) fn validated(url:&str,old:Option<&Asset>)->Option<Asset>{
    if let Some(prev)=old{
        if prev.stamp.is_some()&&prev.stamp==stamp(&resolve(url)?){return Some(prev.clone())}
    }
    let file=read(url)?;
    if url.ends_with(".js"){
        let src=std::str::from_utf8(&file.body).ok()?;
        let arena=oxc_allocator::Allocator::default();
        let result=oxc_parser::Parser::new(&arena,src,oxc_span::SourceType::cjs()).parse();
        if !result.diagnostics.is_empty(){return None}
    }
    Some(file)
}
pub fn read(url:&str)->Option<Asset>{
    let path=resolve(url)?;
    let stamp=stamp(&path);
    let body=disk(&path)?;
    let body=if path.starts_with("public/")||path.starts_with("plugins/"){locale::localize_for(&path,url,body)?}else{body};
    if body.iter().all(u8::is_ascii_whitespace){return None}
    let mime=match url.rsplit('.').next()?{
        "js"=>"text/javascript; charset=utf-8","css"=>"text/css; charset=utf-8",
        "png"=>"image/png","woff2"=>"font/woff2","svg"=>"image/svg+xml",
        "json"=>"application/manifest+json","/"|"html"=>"text/html; charset=utf-8",_=>return None
    };
    let mut file=Asset::new(body,mime);
    file.stamp=stamp;
    Some(file)
}
