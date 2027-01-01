pub(in crate::store::artifacts) fn allowed(ext:&str)->bool{
    kind(ext).0!="file"||matches!(ext,"docx"|"xlsx"|"pptx"|"hwp"|"hwpx"|"zip"|"7z"|"tar"|"gz"|
        "obj"|"stl"|"gltf"|"glb"|"ply"|"parquet"|"ipynb"|"mmd"|"mermaid"|"odt"|"ods"|"exr"|"epub"|"tgz"|
        "exe"|"msi"|"msix"|"appx"|"dmg"|"pkg"|"appimage"|"deb"|"rpm"|"apk"|"ipa"|"aab"|"whl"|"jar"|"war")
}
pub(in crate::store::artifacts) fn kind(ext:&str)->(&'static str,&'static str){
    match ext{
        "png"|"apng"=>("image","image/png"),"jpg"|"jpeg"=>("image","image/jpeg"),
        "gif"=>("image","image/gif"),"webp"=>("image","image/webp"),
        "svg"=>("image","image/svg+xml"),"bmp"=>("image","image/bmp"),
        "avif"=>("image","image/avif"),"ico"=>("image","image/x-icon"),
        "mp4"|"m4v"=>("video","video/mp4"),"webm"=>("video","video/webm"),
        "mkv"=>("video","video/x-matroska"),"mov"=>("video","video/quicktime"),
        "avi"=>("video","video/x-msvideo"),"mp3"=>("audio","audio/mpeg"),
        "m4a"=>("audio","audio/mp4"),"wav"=>("audio","audio/wav"),
        "ogg"=>("audio","audio/ogg"),"flac"=>("audio","audio/flac"),
        "pdf"=>("pdf","application/pdf"),"htm"|"html"=>("html","text/html; charset=utf-8"),
        "md"=>("markdown","text/plain; charset=utf-8"),"json"=>("text","application/json"),
        "txt"|"log"|"csv"|"tsv"|"jsonl"|"yaml"|"yml"|"tex"|"bib"|"py"|"rs"|"js"|"cjs"|"mjs"|
        "ts"|"tsx"|"jsx"|"css"|"xml"|"sql"|"java"|"go"|"c"|"cpp"|"h"|"toml"|"ps1"|"sh"|
        "scss"|"bat"|"cmd"|"hpp"|"cs"|"csproj"|"sln"|"ini"|"vue"|"svelte"=>("text","text/plain; charset=utf-8"),
        _=>("file","application/octet-stream")
    }
}
