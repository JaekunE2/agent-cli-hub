use super::*;
use std::{path::Path,fs};
mod files;
const BAD:&str="ccd pickle phone GET|POST|DELETE /경로 [JSON] [--device ID] [--out 경로]";
pub(super) async fn request(c:&Client,a:&Args)->Result<()>{
    let mut m=a.pos(2).to_ascii_uppercase();
    let mut at=3;
    if !matches!(&*m,"GET"|"POST"|"DELETE"){m="GET".into();at=2}
    let p=a.pos(at);
    let dev=a.get("device");
    if dev.len()>40||!dev.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'_'|b'-')){return Err(BAD.into())}
    let prefix=if dev.is_empty(){String::new()}else{format!("{dev}/")};
    let mut path=match p{
        "guide"|""=>"guide".into(),
        "devices"=>"devices".into(),
        _ if p.starts_with('/')&&!p.starts_with("//")=>format!("{prefix}api{p}"),
        _=>return Err(BAD.into())
    };
    if a.has("file"){
        if p!="/push"||m!="POST"||a.has("overwrite"){return Err("파일은 새 이름으로 POST /push --file <경로>를 사용하세요.".into())}
        let name=Path::new(a.need("file")?).file_name().and_then(|n|n.to_str()).ok_or(BAD)?;
        path.push_str(&format!("?name={}",encode(a.or("name",name))));
    }
    let mut req=c.pickle_phone(&m,&path)?;
    if a.has("file"){
        let bytes=files::input(a.need("file")?,2<<20)?;
        req=req.header("content-type","application/octet-stream").body(bytes);
    }else if m=="POST"{
        let arg=a.words.get(at+1..).unwrap_or_default().join(" ");
        let raw=if arg=="-"{
            let mut b=vec![];
            std::io::stdin().take(262145).read_to_end(&mut b).map_err(|_|BAD)?;b
        }else if let Some(p)=arg.strip_prefix('@'){files::input(p,262144)?}
        else if arg.is_empty(){b"{}".to_vec()}else{arg.into_bytes()};
        if raw.len()>262144{return Err(BAD.into())}
        let b:V=serde_json::from_slice(&raw).map_err(|_|BAD)?;
        if !b.is_object(){return Err(BAD.into())}
        req=req.json(&b)
    }
    let r=req.send().await.map_err(|_|"기기 연결 응답을 받지 못했습니다.")?;
    files::display(c,a,r).await
}
