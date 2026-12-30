pub fn csp(hub:Option<u16>)->String{
    let frame=hub.map_or_else(||"'none'".into(),|port|format!("http://127.0.0.1:{port} http://localhost:{port}"));
    format!("default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob: data:; font-src 'self' data:; connect-src 'self' blob: data:; worker-src 'self' blob:; child-src 'self' blob:; frame-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors {frame}; upgrade-insecure-requests")
}
pub fn headers<'a>(csp:&'a str,path:&str,ty:&'static str)->[(&'static str,&'a str);8]{
    let cache=if path.starts_with("/_next/static/"){"public,max-age=31536000,immutable"}
        else if path.starts_with("/vendor/"){"public,max-age=86400,stale-while-revalidate=604800"}
        else{"no-cache"};
    [
        ("content-type",ty),("content-security-policy",csp),("cache-control",cache),
        ("x-content-type-options","nosniff"),("referrer-policy","no-referrer"),
        ("cross-origin-opener-policy","same-origin"),("cross-origin-resource-policy","same-origin"),
        ("permissions-policy","accelerometer=(), autoplay=(self), bluetooth=(), camera=(self), clipboard-read=(self), clipboard-write=(self), display-capture=(self), fullscreen=(self), geolocation=(), gyroscope=(), hid=(), magnetometer=(), microphone=(self), midi=(), payment=(), serial=(), usb=(), xr-spatial-tracking=()")
    ]
}
