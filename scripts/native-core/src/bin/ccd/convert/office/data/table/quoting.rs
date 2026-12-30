use super::*;
// csv intentionally tolerates unbalanced quotes. Refuse partial cells.
pub(super) fn validate(input:&str)->Result<()>{
    let (mut start,mut open,mut closed)=(true,false,false);
    let mut it=input.bytes().peekable();
    while let Some(b)=it.next(){
        if open{
            if b==b'"'&&it.next_if_eq(&b'"').is_none(){open=false;closed=true}
            continue
        }
        if matches!(b,b','|b'\n'|b'\r'){start=true;closed=false;continue}
        if closed{return Err(BAD)}
        if start&&b==b'"'{open=true}
        start=false;
    }
    if open{Err(BAD)}else{Ok(())}
}
