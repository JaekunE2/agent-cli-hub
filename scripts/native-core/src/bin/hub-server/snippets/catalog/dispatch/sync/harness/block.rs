use super::*;
use profile::{BEGIN,END};

pub(super) fn render(before:&str,input:&str)->R<(String,&'static str)>{
    if input.contains([ '\0','\u{feff}']) || input.contains(BEGIN)||input.contains(END){return Err(BAD)}
    let eol=if before.contains("\r\n"){"\r\n"}else{"\n"};
    let raw=before.strip_prefix('\u{feff}').unwrap_or(before);
    let bom=&before[..before.len()-raw.len()];
    let expected=input.trim().replace("\r\n","\n").replace('\n',eol);
    let block=if expected.is_empty(){String::new()}else{format!("{BEGIN}{eol}{expected}{eol}{END}")};
    match (raw.matches(BEGIN).count(),raw.matches(END).count()){
        (0,0) if block.is_empty()=>Ok((before.to_owned(),"keep")),
        (0,0)=>{
            let gap=if raw.is_empty()||raw.ends_with('\n'){""}else{eol};
            Ok((format!("{before}{gap}{block}{eol}"),if raw.is_empty(){"create"}else{"append"}))
        }
        (1,1)=>{
            let (head,rest)=raw.split_once(BEGIN).ok_or(STALE)?;
            let (old,tail)=rest.split_once(END).ok_or(STALE)?;
            if !head.is_empty()&&!head.ends_with('\n') || !old.starts_with(['\n','\r'])||
                !old.ends_with('\n') || !tail.is_empty()&&!tail.starts_with(['\n','\r']){return Err(STALE)}
            if !block.is_empty()&&old.trim()==expected{return Ok((before.to_owned(),"keep"))}
            let action=if block.is_empty(){"remove"}else{"replace"};
            Ok((format!("{bom}{head}{block}{tail}"),action))
        }
        _=>Err(STALE),
    }
}

#[cfg(test)]mod tests{
    use super::*;
    #[test]fn preserve_notes(){
        let orig=format!("\u{feff}개인\r\n{BEGIN}\r\nold\r\n{END}\r\n뒷줄");
        let new=render(&orig,"A\nB").unwrap().0;
        assert_eq!(new,orig.replace("old","A\r\nB"));
        assert_eq!(render(&new,"A\nB").unwrap().1,"keep");
        assert_eq!(render(&new,"").unwrap().0,"\u{feff}개인\r\n\r\n뒷줄");
        for bad in [format!("x{BEGIN}\ns\n{END}"),format!("{BEGIN}{orig}"),END.into()]{
            assert!(render(&bad,"ok").is_err())
        }
        assert!(render("",END).is_err());
    }
}
