// Most cursors are at the visible end. Only walk the newly appended text.
pub(super) fn read(s:&str,total:usize,offset:usize)->Option<&str>{
    let mut left=total.checked_sub(offset)?;
    if left==0{return Some("")}
    if offset<=left{return super::tail(s,offset)}
    for (i,ch) in s.char_indices().rev(){
        left=left.checked_sub(ch.len_utf16())?;
        if left==0{return Some(&s[i..])}
    }
    None
}

#[test]
fn live_utf16_tail_matches_forward_scan(){
    for s in ["","a","한글🚀","🧭💻a한🌟","abcdefghij📲자"]{
        let n=s.encode_utf16().count();
        for offset in 0..=n+1{
            assert_eq!(read(s,n,offset),super::tail(s,offset));
        }
    }
}
