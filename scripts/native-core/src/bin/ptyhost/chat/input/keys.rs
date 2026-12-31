pub(super) fn encode(keys:&[serde_json::Value])->Option<String>{
    let mut raw=String::new();
    for k in keys{
        raw.push_str(match k.as_str().unwrap_or(""){
            "enter"=>"\r","esc"=>"\x1b","space"=>" ","tab"=>"\t","backspace"=>"\x7f",
            "up"=>"\x1b[A","down"=>"\x1b[B","right"=>"\x1b[C","left"=>"\x1b[D",
            "ctrl+c"=>"\x03","shift+tab"=>"\x1b[Z","alt+m"=>"\x1bm",
            _=>return None
        });
    }
    Some(raw)
}
