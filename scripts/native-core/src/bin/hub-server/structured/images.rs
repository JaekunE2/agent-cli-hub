use super::*;
use crate::library::files;
use base64::{Engine,engine::general_purpose::STANDARD};
mod wire;
pub use wire::attach;
const MAX: u64 = 16*1024*1024;
const BAD:Fail = (Code::BAD_REQUEST,"작업 폴더 또는 업로드한 이미지 파일을 확인하세요.");

fn resolve(cwd: &str,path: &str) -> Result<(PathBuf,&'static str,u64)> {
    let full = files::absolute(path).map_err(|_|BAD)?;
    let uploads = std::env::current_dir().map_err(|_|IO)?.join("uploads");
    if !(full.starts_with(&uploads) || full.starts_with(files::absolute(cwd).map_err(|_|BAD)?)) ||
        !files::directory(full.parent().ok_or(BAD)?).map_err(|_|BAD)? {return Err(BAD)}
    let meta = crate::history::files::plain(&full).filter(|m|m.is_file()).ok_or(BAD)?;
    let ext = full.extension().and_then(|s|s.to_str()).ok_or(BAD)?.to_ascii_lowercase();
    let kind = match ext.as_str() {
        "png"|"apng" => "png",
        "jpg"|"jpeg" => "jpeg",
        "gif" => "gif",
        "webp" => "webp",
        _ => return Err(BAD),
    };
    Ok((full,kind,meta.len()))
}

pub fn references(c: &V,b: &V) -> Result<Vec<PathBuf>> {
    if c["agent"]!="local" {
        return if rows(&b["imagePaths"]).is_empty(){Ok(vec![])} else {Err(BAD)}
    }
    let cwd = text(&c["cwd"]);
    let mut paths = vec![];
    let mut total = 0;
    let mut add = |file: PathBuf,len: u64| -> Result<()> {
        if !paths.contains(&file) {
            if paths.len()>=4 {return Err(bad("이미지는 한 번에 최대 4장까지 보낼 수 있습니다."))}
            if len>MAX-total {return Err(bad("이미지 첨부 용량은 합계 16MiB까지 지원합니다."))}
            total+=len;
            paths.push(file);
        }
        Ok(())
    };
    if !b["imagePaths"].is_null() {
        for raw in b["imagePaths"].as_array().ok_or(BAD)? {
            let (file,_,len) = resolve(cwd,text(raw))?;
            add(file,len)?;
        }
    }
    static PATHS: LazyLock<regex::Regex> = LazyLock::new(||regex::Regex::new(
        r#"(?im)(?:^|[\s("'\x60])((?:[a-z]:[\\/]|/)[^\r\n"<>\x60]+?\.(?:apng|png|jpe?g|webp|gif))\b"#).unwrap());
    for m in PATHS.captures_iter(text(&b["text"])).take(32) {
        if let Ok((file,_,len)) = resolve(cwd,&m[1]) {add(file,len)?}
    }
    Ok(paths)
}
