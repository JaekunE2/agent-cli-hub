use super::*;
use std::time::SystemTime;

pub fn rev(keys:&[String])->Result<(String,String)> {
    let mut files=vec![];
    for key in keys {
        let path=format!("data/direct-calls/{}.json",digest(key.as_bytes()));
        File::open(&path)?;
        let stamp=crate::history::files::plain(Path::new(&path)).map(|m|(
            m.len(),m.modified().unwrap_or(SystemTime::UNIX_EPOCH),m.created().unwrap_or(SystemTime::UNIX_EPOCH)));
        files.push(stamp);
    }
    let marks=jobs::marks(keys)?;
    let ids=marks.iter().map(|(id,_)|id).collect::<Vec<_>>();
    let scope=digest(format!("{keys:?}{files:?}{ids:?}").as_bytes());
    let rev=digest(format!("{scope}{marks:?}").as_bytes())[..16].to_owned();
    Ok((scope,rev))
}
