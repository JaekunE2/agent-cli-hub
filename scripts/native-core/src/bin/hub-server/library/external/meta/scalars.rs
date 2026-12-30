use super::*;

fn value(s:&str)->Result<String,String>{
    let s=s.trim();
    if s.is_empty()||s.starts_with(['&','*','!','{','[','|','>'])||s.contains(": " )&&!s.starts_with(['\'','"']){
        return Err(BAD.into())
    }
    if s.starts_with('"'){return serde_json::from_str::<String>(s).map_err(|_|BAD.into())}
    if let Some(s)=s.strip_prefix('\''){
        return s.strip_suffix('\'').map(|s|s.replace("''","'")).ok_or_else(||BAD.into())
    }
    Ok(s.to_owned())
}
pub(super) fn parse(raw:&str,allow_list:bool)->Result<Vec<String>,String>{
    let mut quote=None;
    let mut escaped=false;
    let mut list=false;
    let mut result=vec![];
    let mut start=0;
    let mut stop=raw.len();
    for (i,ch) in raw.char_indices(){
        match (ch,quote){
            _ if escaped=>escaped=false,
            ('\\',Some('"'))=>escaped=true,
            (_,Some(q))=>if ch==q{quote=None},
            ('\''|'"',_) if raw[start..i].trim().is_empty()=>quote=Some(ch),
            ('#',_) if i==0||raw[..i].ends_with(char::is_whitespace)=>{stop=i;break}
            ('[',_) if i==0&&allow_list=>{list=true;start=1}
            (',',_) if list=>{result.push(value(&raw[start..i])?);start=i+1}
            _=>{}
        }
    }
    if quote.is_some(){return Err(BAD.into())}
    let rest=raw[start..stop].trim_end();
    let last=if list{rest.strip_suffix(']').ok_or(BAD)?}else{rest};
    if !last.trim().is_empty(){result.push(value(last)?)}
    Ok(result)
}
