use super::*;
pub(super) fn out(name:&str,bytes:Vec<u8>)->Result<Response>{
    let mime=match name.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str(){
        "png"=>"image/png","jpeg"|"jpg"=>"image/jpeg","gif"=>"image/gif","bmp"=>"image/bmp","webp"=>"image/webp",
        "mp3"=>"audio/mpeg","wav"=>"audio/wav","ogg"|"opus"=>"audio/ogg","m4a"=>"audio/mp4","flac"=>"audio/flac",
        "mp4"|"m4v"=>"video/mp4","webm"=>"video/webm","mov"=>"video/quicktime",
        "txt"|"md"|"csv"|"json"=>"text/plain; charset=utf-8","pdf"=>"application/pdf",
        _=>"application/octet-stream",
    };
    let mode=if mime=="application/octet-stream"{"attachment"}else{"inline"};
    let file=percent_encoding::utf8_percent_encode(name,percent_encoding::NON_ALPHANUMERIC);
    let disposition=format!("{mode}; filename*=UTF-8''{file}");
    Ok(([("content-type",mime),("content-disposition",disposition.as_str()),
        ("cache-control","private, no-store"),("x-content-type-options","nosniff"),("referrer-policy","no-referrer"),
        ("content-security-policy","default-src 'none'; sandbox"),("accept-ranges","bytes")],bytes).into_response())
}
