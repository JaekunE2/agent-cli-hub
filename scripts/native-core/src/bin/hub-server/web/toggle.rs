use super::*;
use base64::{Engine,engine::general_purpose::STANDARD};
use axum::http::Uri;
struct Sheet{script:Asset,image:Option<Asset>}
static SHEET:OnceCell<Sheet>=OnceCell::const_new();

fn split(script:&Asset)->Option<Sheet>{
    let text=std::str::from_utf8(&script.body).ok()?;
    let (head,rest)=text.split_once("const SHEET = 'data:image/webp;base64,")?;
    let (encoded,tail)=rest.split_once("';")?;
    let bytes=STANDARD.decode(encoded).ok()?;
    if !bytes.starts_with(b"RIFF")||bytes.get(8..12)!=Some(b"WEBP"){return None}
    let image=Asset::new(bytes,"image/webp");
    let hash=hex(&image.digest[..12]);
    let body=format!("{head}const SHEET = new URL('hub-toggle.webp?h={hash}',document.currentScript?.src || location.href).href;{tail}");
    Some(Sheet{script:Asset::new(body.into_bytes(),script.mime),image:Some(image)})
}
pub(super) async fn get(uri:&Uri)->Option<Asset>{
    let data=SHEET.get_or_try_init(||async{
        spawn_blocking(||{
            let script=files::read("/sakuga-core.js")?;
            Some(split(&script).unwrap_or(Sheet{script,image:None}))
        }).await.ok().flatten().ok_or(())
    }).await.ok()?;
    if uri.path()=="/sakuga-core.js"{return Some(data.script.clone())}
    let image=data.image.as_ref()?;
    (release::query(uri,"h")?==hex(&image.digest[..12])).then(||image.clone())
}
