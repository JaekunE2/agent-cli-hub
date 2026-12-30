use super::*;
use crate::code::review::Kind;

pub(super) fn build(name:&str,args:&V,file:&str,source:&str,kind:Kind)->Option<Option<String>>{
    if name=="make_dir"{return (kind==Kind::New).then_some(None)}
    if name=="delete_path"{
        return (kind!=Kind::New&&args["recursive"]!=true).then_some(None)
    }
    if matches!(kind,Kind::Folder|Kind::Link){return None}
    if name=="apply_patch"&&(kind==Kind::New)!=patch::creates(text(&args["patch"])){return None}
    let next=match name{
        "write_file"=>text(&args["content"]).to_owned(),
        "edit_file"=>{
            let old=text(&args["old_text"]);
            if old.is_empty()||source.find(old)?!=source.rfind(old)?{return None}
            source.replacen(old,text(&args["new_text"]),1)
        }
        "apply_patch"=>patch::apply(text(&args["patch"]),file,source)?,
        _=>return None,
    };
    ((kind==Kind::New||next!=source)&&next.len()<=1024*1024&&!next.contains('\0')).then_some(Some(next))
}

fn diff(old:&str,new:&str)->String{
    let first=old.chars().zip(new.chars()).take_while(|(a,b)|a==b).map(|(c,_)|c.len_utf8()).sum();
    let (before,old)=old.split_at(first);
    let new=&new[first..];
    let same:usize=old.chars().rev().zip(new.chars().rev()).take_while(|(a,b)|a==b)
        .map(|(c,_)|c.len_utf8()).sum();
    let line=before.matches('\n').count()+1;
    let col=before.rsplit('\n').next().unwrap_or_default().chars().count()+1;
    format!("{line}행 {col}열부터\n변경 전 {}\n변경 후 {}",json!(&old[..old.len()-same]),json!(&new[..new.len()-same]))
}

pub(super) fn title(token:&str,cwd:&str,rel:&str,source:&str,next:Option<&str>,kind:Kind)->Option<String>{
    let path=Path::new(cwd).join(rel);
    let hash=crate::schedule::storage::digest(source.as_bytes());
    let action=match next{
        Some(value) if kind==Kind::New=>format!("새 파일 생성 · {}",json!(value)),
        None if kind==Kind::New=>"새 폴더 생성".into(),
        None if kind==Kind::Folder=>"빈 폴더를 허브 휴지통으로 이동합니다.".into(),
        None if kind==Kind::Link=>"링크만 허브 휴지통으로 이동합니다. 연결 대상은 유지됩니다.".into(),
        Some(value)=>format!("파일 수정 · {}",diff(source,value)),
        None=>"파일을 허브 휴지통으로 이동합니다.".into(),
    };
    let info=if kind==Kind::Text{format!("원본 {}바이트 · {}\n",source.len(),&hash[..12])}else{String::new()};
    let title=format!("로컬 모델 · 파일 변경 확인\n{}\n{info}{action}",path.display());
    if title.encode_utf16().count()>1950||title.chars().any(|c|matches!(c,
        '\u{2028}'..='\u{202e}'|'\u{2060}'..='\u{206f}'|'\u{200b}'..='\u{200f}'|'\u{061c}'|'\u{feff}'))||
        [source,next.unwrap_or_default(),&title].iter().any(|s|crate::redaction::clean(s,token)!=*s){return None}
    Some(title)
}
