use super::*;
use crate::history::parse;
use cache::{Key,Window};
use paths::Name;
mod local;

// Fingerprint the compressed bytes on the same read that verifies the transcript.
// A cache hit can then skip decompression and parsing, even for older pages.
struct Archive<'a>{
    file:&'a fs::File,hash:Sha256,cancel:&'a api::Cancel,start:Instant
}
impl Read for Archive<'_>{
    fn read(&mut self,buf:&mut [u8])->std::io::Result<usize>{
        if self.start.elapsed().as_secs()>=60||self.cancel.stopped(){
            return Err(std::io::ErrorKind::TimedOut.into())
        }
        let n=self.file.read(buf)?;
        self.hash.update(&buf[..n]);
        Ok(n)
    }
}

fn line(out:&mut Window,raw:&[u8],info:&Name,before:usize)->Result<()>{
    if raw.iter().all(u8::is_ascii_whitespace){return Ok(())}
    let Ok(e)=serde_json::from_slice::<V>(raw)else{out.skipped+=1;return Ok(())};
    if info.agent=="codex"{
        if e["type"]=="session_meta"&&!e["payload"]["id"].is_null()&&e["payload"]["id"]!=info.id{return Err(ERROR)}
        if e["type"]!="response_item"||e["payload"]["type"]!="message"{return Ok(())}
    }
    if let Some(row)=parse::event(info.agent,&e,&mut parse::Info::default(),false,65537){
        let body=text(&row["text"]);
        let visible=if body.encode_utf16().count()>65536{cut(body,65536)+"… (일부 생략)"}else{body.to_owned()};
        out.add(before,text(&row["role"]),visible)
    }
    Ok(())
}
pub(super) fn read(dir:&Path,b:&V,cancel:&api::Cancel)->Result<V>{
    let name=text(&b["name"]);
    let info=paths::parse(name).ok_or(ERROR)?;
    let before=match b.get("before"){
        None=>usize::MAX,
        Some(n)=>n.as_u64().filter(|n|(1..=9007199254740991).contains(n)).ok_or(ERROR)? as usize
    };
    let path=dir.join(name);
    let file=paths::open(&path)?;
    let key=Key::of(&path,&file)?;
    let at=Instant::now();
    let mut buf=[0u8;65536];
    let mut archive=Archive{file:&file,hash:Sha256::new(),cancel,start:at};
    if let Some((body,expected))=cache::get(&key,info.id,before){
        while archive.read(&mut buf).map_err(|_|ERROR)?!=0{}
        let actual:[u8;32]=std::mem::take(&mut archive.hash).finalize().into();
        if Key::of(&path,&file)?!=key{return Err(ERROR)}
        if actual==expected{return Ok(body)}
        // Recompression can change the archive while preserving its verified text.
        cache::clear();
        archive.file.rewind().map_err(|_|ERROR)?;
    }
    let mut zip=flate2::read::MultiGzDecoder::new(&mut archive);
    let mut out=Window::default();
    let mut bytes=0;
    let mut hash=Sha256::new();
    let mut pending=vec![];
    let mut skip=false;
    loop{
        if at.elapsed().as_secs()>=60||cancel.stopped(){return Err(ERROR)}
        let n=zip.read(&mut buf).map_err(|_|ERROR)?;
        if n==0{break}
        bytes+=n;
        if bytes>1024*1024*1024{return Err(ERROR)}
        hash.update(&buf[..n]);
        if info.agent=="local"{
            if bytes>32*1024*1024{return Err(ERROR)}
            pending.extend_from_slice(&buf[..n]);
            continue
        }
        for piece in buf[..n].split_inclusive(|b|*b==b'\n'){
            if !skip{
                pending.extend_from_slice(piece);
                if pending.len()>4194304{skip=true;out.skipped+=1}
            }
            if piece.ends_with(b"\n"){
                if !skip{line(&mut out,&pending,&info,before)?}
                pending.clear();
                skip=false;
            }
        }
    }
    if !info.digest.eq_ignore_ascii_case(&crate::hex(&hash.finalize()))||Key::of(&path,&file)?!=key{return Err(ERROR)}
    if info.agent=="local"{local::read(&mut out,&pending,info.id,before,cancel)?}
    else if !skip{line(&mut out,&pending,&info,before)?}
    let body=out.page(info.id,before).ok_or(ERROR)?;
    out.compressed_sha256=archive.hash.finalize().into();
    cache::put(key,out);
    Ok(body)
}
