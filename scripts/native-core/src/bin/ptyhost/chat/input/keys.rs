use super::*;
pub(super) fn send(t:&mut Term,keys:&[V])->Reply{
    let mut raw=String::new();
    for k in keys{
        raw.push_str(match k.as_str().unwrap_or(""){
            "enter"=>"\r","esc"=>"\x1b","space"=>" ","tab"=>"\t","backspace"=>"\x7f",
            "up"=>"\x1b[A","down"=>"\x1b[B","right"=>"\x1b[C","left"=>"\x1b[D",
            "ctrl+c"=>"\x03","shift+tab"=>"\x1b[Z","alt+m"=>"\x1bm",
            _=>return fail("INVALID_INPUT","지원하지 않는 터미널 키입니다.")
        });
    }
    if !write(t,&raw){return fail("INPUT_FAILED","터미널 키 입력을 전달하지 못했습니다.")}
    (200,json!({"ok":true}))
}
