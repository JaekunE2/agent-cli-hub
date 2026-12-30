use super::*;

pub(in crate::structured::tools::changes) fn normalize(raw:&str)->Option<String>{
    if raw.encode_utf16().count()>64000{return None}
    let mut body=raw.trim_start();
    if let Some(fenced)=body.strip_prefix("```"){
        let (language,content)=fenced.split_once('\n')?;
        if !matches!(language.trim().to_ascii_lowercase().as_str(),""|"patch"|"diff"|"sh"|"bash"){return None}
        body=content.trim_end().strip_suffix("```")?;
        if !body.ends_with('\n'){return None}
    }
    if body.starts_with("apply_patch"){
        let spec=schema::parameters("apply_patch")?;
        let parsed=tool_args::prepare("apply_patch",json!(body),&spec).ok()?;
        return Some(text(&parsed["patch"]).to_owned())
    }
    Some(if body.ends_with('\n'){body.to_owned()}else{format!("{body}\n")})
}

fn index(line:&str)->Option<()>{
    let mut parts=line.strip_prefix("index ")?.split(' ');
    let (a,b)=parts.next()?.split_once("..")?;
    if ![a,b].iter().all(|s|(4..=64).contains(&s.len())&&s.bytes().all(|c|c.is_ascii_hexdigit())){return None}
    if !matches!(parts.next(),None|Some("100644"|"100755"))||parts.next().is_some(){return None}
    Some(())
}

pub(in crate::structured::tools::changes) fn path(patch:&str)->Option<&str>{
    let mut lines=patch.lines();
    let mut first=lines.next()?;
    if first=="*** Begin Patch"{
        let file=lines.next()?;
        return file.strip_prefix("*** Update File: ").or_else(||file.strip_prefix("*** Add File: "))
    }
    if first.starts_with("diff --git "){
        first=lines.next()?;
        if first=="new file mode 100644"{first=lines.next()?}
        if first.starts_with("index "){index(first)?;first=lines.next()?}
    }
    let old=first.strip_prefix("--- ")?;
    let new=lines.next()?.strip_prefix("+++ ")?;
    if old=="/dev/null"{return new.strip_prefix("b/")}
    if old==new{return Some(old)}
    let path=old.strip_prefix("a/")?;
    (new.strip_prefix("b/")?==path).then_some(path)
}
