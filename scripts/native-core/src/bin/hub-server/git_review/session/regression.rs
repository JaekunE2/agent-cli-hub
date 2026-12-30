use super::*;
fn check(root:&str,path:&str)->Option<bool>{
    let data=stats::bytes(root,path).ok()?;
    let src=std::str::from_utf8(&data).ok()?.trim_start_matches('\u{feff}');
    if path.to_ascii_lowercase().ends_with(".json"){
        return Some(serde_json::from_str::<serde::de::IgnoredAny>(src).is_ok())
    }
    if src.contains("import.meta")||src.lines().map(str::trim_start).any(|s|
        s.starts_with("export ")||s.starts_with("import ")||s.starts_with("import{")){return None}
    let allocator=oxc_allocator::Allocator::default();
    let result=oxc_parser::Parser::new(&allocator,src,oxc_span::SourceType::cjs()).parse();
    Some(result.diagnostics.is_empty())
}
pub(super) fn read(root:&str,changed:&[&str])->V{
    let mut tested=0u32;
    let mut errors=Vec::new();
    let mut total=0u32;
    for path in changed{
        let ext=Path::new(path).extension().and_then(|s|s.to_str()).unwrap_or_default().to_ascii_lowercase();
        if !matches!(&*ext,"js"|"cjs"|"json"){continue}
        total+=1;
        if total>40||!stats::allowed(path){continue}
        if let Some(ok)=check(root,path){
            tested+=1;
            if !ok{errors.push(path)}
        }
    }
    json!({"errors":errors,"checked":tested,"skipped":total-tested})
}
