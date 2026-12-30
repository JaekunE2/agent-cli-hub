use super::*;
mod web;
mod ocr;

pub(super) async fn run(b:Value)->Output{
    static LIMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(3);
    let _permit=LIMIT.try_acquire().map_err(|_|"다른 자료를 처리 중입니다.")?;
    let lock=GATE.lock().await;
    let binding=b["binding"].clone();
    let allowed=tokio::task::spawn_blocking(move||{
        let _guard=lock;
        config::load().is_ok_and(|c|!c.external&&c.binding==binding)
    }).await.unwrap_or(false);
    if !allowed{return Err(REFRESH.into())}
    if b["action"]=="clip"{
        let url=text(&b["url"]);
        return tokio::time::timeout(std::time::Duration::from_secs(18),web::fetch(url))
            .await.ok().flatten().ok_or_else(||"공개 HTTPS 문서를 읽을 수 없습니다. UTF-8 HTML이나 텍스트 파일로 가져오세요.".into())
    }
    static OCR:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(1);
    let permit=OCR.try_acquire().map_err(|_|"다른 이미지의 문자 인식이 진행 중입니다.")?;
    tokio::task::spawn_blocking(move||{
        let _permit=permit;
        ocr::run(text(&b["image"]))
    }).await.map_err(|_|BAD)?
}
