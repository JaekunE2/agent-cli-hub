use base64::{Engine,engine::general_purpose::STANDARD};
use qrcodegen::{QrCode,QrCodeEcc};
use std::fmt::Write;

pub fn image(url:&str)->Option<String>{
    let qr=QrCode::encode_text(url,QrCodeEcc::Medium).ok()?;
    let side=qr.size()+8;
    let mut svg=format!(r#"<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220" viewBox="0 0 {side} {side}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d=""#);
    for y in 0..qr.size(){
        for x in 0..qr.size(){
            if qr.get_module(x,y){write!(svg,"M{} {}h1v1h-1z",x+4,y+4).ok()?}
        }
    }
    svg.push_str("\"/></svg>");
    Some(format!("data:image/svg+xml;base64,{}",STANDARD.encode(svg)))
}
