use super::*;

#[tokio::test]
async fn restrict_media(){
    assert_eq!(kind(b"<svg onload=x>"),"application/octet-stream");
    assert_eq!(kind(b"\x89PNG\r\n\x1a\n"),"image/png");
    let mut h=HeaderMap::new();
    h.insert("x-hub-relay-role","remote".parse().unwrap());
    assert_eq!(save(h,Bytes::from_static(b"hi")).await.unwrap_err(),Code::FORBIDDEN);
    let mut q=Params::new();
    q.insert("id".into(),"../test".into());
    assert_eq!(read(HeaderMap::new(),Query(q)).await.unwrap_err(),Code::BAD_REQUEST);
}
