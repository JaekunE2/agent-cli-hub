use super::*;
pub(in crate::approval) fn selected(rows:&[String],kind:&str)->Option<(u8,u8)>{
    if !matches!(kind,"approval"|"selection"){return None}
    let mut count=0;
    let mut checked=None;
    for row in rows.iter().skip(rows.len().saturating_sub(16)){
        let item=row.trim_start_matches([' ','│','┃']);
        let label=item.trim_start_matches(['›','❯','>','▶','●']).trim_start();
        let Some((key,rest))=label.split_once(['.',')'])else{continue};
        if key.len()!=1||!rest.starts_with(' '){continue}
        let Some(n)=key.parse::<u8>().ok()else{continue};
        if n!=count+1{return None}
        count=n;
        if item!=label&&checked.replace(n).is_some(){return None}
    }
    (count>=2).then_some((checked?,count))
}
impl Monitor{
    pub(in crate::approval) fn accept(&mut self,data:&str){
        let Some((current,total))=self.selected.take()else{return};
        let number=match data{
            "\r"|"\n"|"\r\n"=>current,
            s if s.len()==1&&s.as_bytes()[0].is_ascii_digit()=>s.as_bytes()[0]-b'0',
            _=>return
        };
        if (1..=total).contains(&number){self.note("selection",&format!("{total}개 항목 중 {number}번 선택"))}
    }
}
