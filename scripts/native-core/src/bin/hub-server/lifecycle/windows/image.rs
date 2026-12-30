use super::*;
pub(super) fn encode(pixels:&[u8],w:usize,h:usize,limit:usize,old:&str)->Option<axum::response::Response>{
    let width=limit.clamp(120,1920).min(w);
    if width==0||h==0||w.checked_mul(h)?.checked_mul(4)?!=pixels.len(){return None}
    let height=(h*width/w).max(1);
    let mut rgb=Vec::with_capacity(width*height*3);
    for y in 0..height{
        let start=(y*h/height)*w;
        for x in 0..width{
            let i=4*(start+x*w/width);
            rgb.extend([pixels[i+2],pixels[i+1],pixels[i]]);
        }
    }
    let hash=crate::schedule::storage::digest(&rgb);
    let tag=format!("\"{width}x{height}-{}\"",&hash[..24]);
    let mut response=axum::http::Response::builder().header("cache-control","no-store, no-cache, must-revalidate, max-age=0")
        .header("etag",&tag);
    if tag==old{return response.status(Code::NOT_MODIFIED).body(axum::body::Body::empty()).ok()}
    let mut data=Vec::new();
    let mut encoder=png::Encoder::new(&mut data,width as u32,height as u32);
    encoder.set_color(png::ColorType::Rgb);
    encoder.set_depth(png::BitDepth::Eight);
    encoder.write_header().ok()?.write_image_data(&rgb).ok()?;
    response=response.header("content-type","image/png");
    response.body(axum::body::Body::from(data)).ok()
}
