use super::*;

// Split only at unprefixed file headers. Hunk content always carries its own prefix.
pub(in crate::structured::tools::changes) fn split(raw:&str)->Option<Vec<V>>{
    let patch=normalize(raw)?;
    let codex=patch.starts_with("*** Begin Patch");
    let mut lines=patch.split_inclusive('\n');
    if codex&&(lines.next()?.trim_end()!="*** Begin Patch"||lines.next_back()?.trim_end()!="*** End Patch"){return None}
    let mut bodies=Vec::<String>::new();
    for line in lines{
        let start=if codex{line.starts_with("*** Add File: ")||line.starts_with("*** Update File: ")}
            else{line.starts_with("diff --git ")||bodies.is_empty()};
        if start{
            if bodies.len()>=16{return None}
            bodies.push(String::new())
        }
        bodies.last_mut()?.push_str(line);
    }
    if bodies.is_empty(){return None}
    Some(bodies.into_iter().map(|body|{
        let s=if codex{format!("*** Begin Patch\n{body}*** End Patch\n")}else{body};
        json!({"patch":s})
    }).collect())
}

pub(in crate::structured::tools::changes) fn creates(raw:&str)->bool{
    raw.lines().nth(1).is_some_and(|s|s.starts_with("*** Add File: "))||
        raw.lines().take(4).any(|l|l=="--- /dev/null")
}
