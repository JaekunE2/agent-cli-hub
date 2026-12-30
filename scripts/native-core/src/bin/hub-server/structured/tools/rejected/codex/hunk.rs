use super::matcher::position;
mod output;

pub(super) fn update(out:&mut Vec<String>,mut body:Vec<&str>,source:&str,budget:&mut usize)->Option<()>{
    let original:Vec<_>=source.split_terminator('\n').collect();
    if !body.iter().any(|s|s.starts_with("@@"))&&body.iter().any(|s|s.starts_with('-'))&&body.iter().any(|s|s.starts_with('+')){
        body.insert(0,"@@");
    }
    if body.is_empty(){return None}
    let (mut start,mut shift)=(0usize,0isize);
    let mut lines=body.into_iter().peekable();
    while let Some(header)=lines.next(){
        let anchor=header.strip_prefix("@@")?.trim();
        if !anchor.is_empty(){start=position(&original,&[anchor],start,false,budget)?}
        let mut block=vec![];
        let mut eof=false;
        while lines.peek().is_some_and(|s|!s.starts_with("@@")){
            let line=lines.next()?;
            if line=="*** End of File"{eof=true;continue}
            if line.is_empty(){block.push(" ")}
            else if line.starts_with([' ','-','+']){block.push(line)}
            else{return None}
        }
        if !block.iter().any(|s|s.starts_with(['+','-'])){return None}
        let old:Vec<_>=block.iter().filter(|s|!s.starts_with('+')).map(|s|&s[1..]).collect();
        let added=block.iter().filter(|s|!s.starts_with('-')).count();
        if old.is_empty()&&!original.is_empty(){return None}
        let at=if old.is_empty(){0}else{position(&original,&old,start,eof,budget)?};
        let next=at.checked_add_signed(shift)?+usize::from(added>0);
        out.push(format!("@@ -{},{} +{},{} @@",at+usize::from(!old.is_empty()),old.len(),next,added));
        output::write(out,&block,&original,source,at,old.len(),added)?;
        shift+=added as isize-old.len() as isize;
        start=at+old.len();
    }
    Some(())
}
