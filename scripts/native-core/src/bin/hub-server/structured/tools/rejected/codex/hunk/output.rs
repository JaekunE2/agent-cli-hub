const END:&str="\\ No newline at end of file";

pub(super) fn write(out:&mut Vec<String>,block:&[&str],original:&[&str],source:&str,
    at:usize,old:usize,mut new:usize)->Option<()>{
    let mut cursor=at;
    let crlf=source.contains("\r\n");
    let trailing=source.ends_with('\n');
    for line in block{
        let tag=line.chars().next()?;
        let old_end=tag!='+'&&cursor+1==original.len();
        if tag!='-'{new=new.checked_sub(1)?}
        let new_end=tag!='-'&&at+old==original.len()&&new==0;
        let value=if tag=='+'{
            let cr=if crlf&&(!new_end||trailing){"\r"}else{""};
            format!("{}{cr}",&line[1..])
        }else{
            cursor+=1;
            original.get(cursor-1)?.to_string()
        };
        if tag==' '&&!trailing&&old_end!=new_end{
            out.push(format!("-{value}"));
            if old_end{out.push(END.into())}
            let cr=if crlf&&!new_end{"\r"}else{""};
            out.push(format!("+{}{cr}",value.trim_end_matches('\r')));
            if new_end{out.push(END.into())}
        }else{
            out.push(format!("{tag}{value}"));
            if !trailing&&!source.is_empty()&&(old_end||new_end){out.push(END.into())}
        }
    }
    Some(())
}
