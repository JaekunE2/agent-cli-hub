fn mime(ext:&str)->Option<&'static str>{
    Some(match ext.to_ascii_lowercase().as_str(){
        "html"=>"text/html; charset=utf-8","js"|"mjs"=>"text/javascript; charset=utf-8",
        "css"=>"text/css; charset=utf-8","json"=>"application/json; charset=utf-8",
        "webmanifest"=>"application/manifest+json; charset=utf-8","txt"=>"text/plain; charset=utf-8",
        "xml"=>"application/xml; charset=utf-8","svg"=>"image/svg+xml","png"=>"image/png",
        "jpg"|"jpeg"=>"image/jpeg","webp"=>"image/webp","avif"=>"image/avif","gif"=>"image/gif",
        "ico"=>"image/x-icon","woff"=>"font/woff","woff2"=>"font/woff2","ttf"=>"font/ttf",
        "otf"=>"font/otf","wasm"=>"application/wasm","gz"=>"application/gzip",
        "pfb"|"bcmap"|"bin"|"data"|"traineddata"|"onnx"=>"application/octet-stream",
        "icc"=>"application/vnd.iccprofile","mp3"=>"audio/mpeg","wav"=>"audio/wav",
        "mp4"=>"video/mp4","webm"=>"video/webm","ogg"=>"audio/ogg",
        _=>return None
    })
}
