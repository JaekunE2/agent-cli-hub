// OSC 7/9 is a display hint only. Do not resolve or access the reported path here.
#[derive(Default)]
pub(super) struct Folder{
    pub(super) hint:Option<String>,pending:String,
}
fn parse(seq:&str)->Option<String>{
    let path=if let Some(s)=seq.strip_prefix("9;9;"){
        s.trim_matches('"').to_owned()
    }else{
        let s=seq.strip_prefix("7;file://")?;
        let s=s.strip_prefix("localhost/").or_else(||s.strip_prefix('/'))?;
        percent_encoding::percent_decode_str(s).decode_utf8().ok()?.into_owned()
    };
    let b=path.as_bytes();
    if b.len()<3||!b[0].is_ascii_alphabetic()||b[1]!=b':'||!matches!(b[2],b'/'|b'\\')||
        path[2..].contains([':','"','*','?','|','<','>'])||path.chars().any(char::is_control)||
        path.split(['\\','/']).any(|p|matches!(p,".."|".")){return None}
    Some(path.replace('/',"\\"))
}
impl Folder{
    pub(super) fn observe(&mut self,s:&str){
        let mut prior=std::mem::take(&mut self.pending);
        let mut rest=if prior.is_empty(){s}else{prior.push_str(s);&prior};
        while let Some((_,part))=rest.split_once("\x1b]"){
            let i=part.find(['\x07','\x1b']).unwrap_or(part.len());
            let end=&part[i..];
            if end.is_empty()||end=="\x1b"{
                if i<=4096{
                    self.pending.push_str("\x1b]");
                    self.pending.push_str(part);
                }
                return
            }
            if i<=4096&&(end.starts_with('\x07')||end.starts_with("\x1b\\")){
                if let Some(dir)=parse(&part[..i]){self.hint=Some(dir)}
            }
            rest=end;
        }
        if rest.ends_with('\x1b'){self.pending.push('\x1b')}
    }
}
#[test]
fn only_local_hints(){
    let mut f=Folder::default();
    for s in ["abc\x1b","]7;file:///D:/new%20dir\x1b","\\"]{f.observe(s)}
    assert_eq!(f.hint.as_deref(),Some(r"D:\new dir"));
    f.observe("\x1b]9;9;\"C:\\경로\"\x07");
    f.observe("\x1b]7;file://other/D:/path\x07\x1b]9;9;\\\\share\\bad\x07\x1b]7;file:///D:/a%0db\x07");
    assert_eq!(f.hint.as_deref(),Some(r"C:\경로"));
    f.observe(&format!("\x1b]9;9;D:/{}","z".repeat(5000)));
    assert!(f.pending.is_empty());
}
