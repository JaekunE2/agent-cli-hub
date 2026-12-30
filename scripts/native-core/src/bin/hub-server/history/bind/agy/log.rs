use super::*;
use std::{io::{Read,Seek,SeekFrom},sync::LazyLock,time::UNIX_EPOCH};
use regex::Regex;

static LINE:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r"^[A-Z]\d{4}\s+\S+\s+([0-9]+)\s+.*?(?i:\b(?:Created|Streaming|Full redraw completed.*?for|Sending user message to)\s+conversation\s+([a-f0-9-]{36})\b)"
).unwrap());

pub(super) fn find(file:&Path,p:&V)->Option<String>{
    let pid=p["pid"].as_u64()?;
    let mut handle=crate::history::agy::live(file)?;
    let meta=handle.metadata().ok()?;
    let stamp=meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis();
    if stamp<(p["spawned"].as_u64()?.saturating_sub(1000) as u128){return None}
    let start=meta.len().saturating_sub(256*1024);
    handle.seek(SeekFrom::Start(start)).ok()?;
    let mut tail=vec![];
    handle.take(meta.len()-start).read_to_end(&mut tail).ok()?;
    let data=String::from_utf8_lossy(&tail);
    let clean=if start!=0{data.split_once('\n')?.1}else{data.as_ref()};
    for line in clean.lines().rev(){
        let Some(m)=LINE.captures(line)else{continue};
        if m[1].parse::<u64>().ok()!=Some(pid){continue}
        return files::valid(&m[2]).then(||m[2].to_ascii_lowercase())
    }
    None
}
