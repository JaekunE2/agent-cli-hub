use super::*;

pub(super) fn line(exe:&Path,args:&[&str])->Option<Vec<u16>>{
    let mut line=format!("\"{}\"",exe.to_str()?);
    for arg in args{
        // CRT quoting doubles the backslashes before quotes and before the closing quote.
        line.push_str(" \"");
        let mut count=0;
        for ch in arg.chars(){
            if ch=='\\'{count+=1;continue}
            if ch=='"'{count=count*2+1}
            line.extend(std::iter::repeat_n('\\',count));
            count=0;
            line.push(ch);
        }
        line.extend(std::iter::repeat_n('\\',count*2));
        line.push('"');
    }
    (!line.contains('\0')).then(||wide(&line))
}

pub(super) fn env(dir:&str)->Option<Vec<u16>>{
    let root=std::env::var("SystemRoot").ok()?;
    if !Path::new(&root).is_absolute(){return None}
    // Windows derives the package's private AC and Temp paths from LOCALAPPDATA.
    Some(wide(&format!("LOCALAPPDATA={dir}\0PATH={root}\\System32\0SystemRoot={root}\0TEMP={dir}\0TMP={dir}\0WINDIR={root}\0")))
}

#[test]
fn environment_uses_only_the_staged_local_appdata(){
    let root=r"C:\private work";
    let vars=String::from_utf16(&env(root).unwrap()).unwrap();
    assert!(vars.starts_with(&format!("LOCALAPPDATA={root}\0")));
    assert!(vars.ends_with("\0\0"));
    assert_eq!(vars.split('\0').filter_map(|v|v.split_once('=').map(|p|p.0)).collect::<Vec<_>>(),
        ["LOCALAPPDATA","PATH","SystemRoot","TEMP","TMP","WINDIR"]);
}

#[test]
fn quote_literal_arguments(){
    let data=line(Path::new("program name.exe"),&["",r#"a"b"#,r"end\", "한글"]).unwrap();
    assert_eq!(String::from_utf16(&data[..data.len()-1]).unwrap(),r#""program name.exe" "" "a\"b" "end\\" "한글""#);
}
