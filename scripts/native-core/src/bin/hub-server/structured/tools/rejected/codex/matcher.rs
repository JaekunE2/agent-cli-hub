fn normalize(s:&str,level:u8)->&str{
    match level{0=>s,1=>s.trim_end(),_=>s.trim()}
}

pub(super) fn position(src:&[&str],expected:&[&str],start:usize,eof:bool,budget:&mut usize)->Option<usize>{
    let end=src.len().checked_sub(expected.len())?;
    if start>end{return None}
    let begin=if eof{end}else{start};
    for level in 0..3{
        let mut found=None;
        'search:for index in begin..=end{
            for (i,line) in expected.iter().enumerate(){
                let raw=src[index+i].trim_end_matches('\r');
                *budget=budget.checked_sub(raw.len()+1)?;
                if normalize(raw,level)!=normalize(line,level){continue 'search}
            }
            if found.is_some(){return None}
            found=Some(index);
        }
        if found.is_some(){return found}
    }
    None
}
