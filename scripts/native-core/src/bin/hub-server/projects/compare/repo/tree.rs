use super::*;
pub(super) fn files(cwd:&str,commit:&str)->Checked<Vec<u8>>{
    if !repository::commit(commit){return Err(stale())}
    let list=git(cwd,&["ls-tree","-r","-z","-l",commit,"--","."]).ok_or_else(stale)?;
    let (mut total,mut names,mut tree)=(0usize,HashSet::new(),Vec::new());
    for line in list.split('\0').filter(|s|!s.is_empty()){
        let (head,name)=line.split_once('\t').ok_or_else(bad)?;
        let bits=head.split_whitespace().collect::<Vec<_>>();
        if bits.len()!=4||!matches!(bits[0],"100644"|"100755")||!paths::safe(name){continue}
        let size=bits[3].parse::<usize>().map_err(|_|bad())?;
        total=total.saturating_add(size);
        if total>32*1024*1024||names.len()>=2048||!names.insert(name.to_lowercase()){
            return Err(err(StatusCode::CONFLICT,"파일이 많은 저장소는 하위 작업 폴더에서 비교하세요."))
        }
        tree.extend(line.as_bytes());
        tree.push(0);
    }
    Ok(tree)
}
