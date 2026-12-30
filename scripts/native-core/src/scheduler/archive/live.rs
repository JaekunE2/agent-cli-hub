use super::*;
pub enum Output{
    Archive(Vec<u8>),
    Live(fs::File,usize)
}
pub fn load(r:&V)->Option<(Output,String)>{
    let path=Path::new(r["path"].as_str()?);
    let ext=path.extension().and_then(|s|s.to_str())
        .filter(|s|!s.is_empty()&&s.len()<=16&&s.bytes().all(|b|b.is_ascii_alphanumeric()))
        .unwrap_or("bin").to_ascii_lowercase();
    let size=usize::try_from(r["size"].as_u64()?).ok()?;
    Some((Output::Live(existing::open(r)?,size),ext))
}
