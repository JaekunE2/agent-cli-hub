use super::*;
pub(in crate::projects::compare) struct Input{
    pub files:V,
    pub test:String,
    pub tree:Vec<u8>,
    pub modes:HashMap<String,String>,
}
impl Input{
    pub fn gather(scope:&Scope,v:&V,token:&str)->Checked<Self>{
        let tree=tree::files(&scope.cwd,parent(v))?;
        let mut selected=Vec::new();
        let mut model=vec![];
        let (mut text,mut modes,mut context)=(0usize,HashMap::new(),json!({}));
        let mut test=s(&v["path"]).is_empty().then(String::new);
        let list=std::str::from_utf8(&tree).map_err(|_|bad())?;
        for line in list.split('\0').filter(|s|!s.is_empty()){
            let (head,name)=line.split_once('\t').ok_or_else(bad)?;
            let bits=head.split_whitespace().collect::<Vec<_>>();
            let size=bits[3].parse::<usize>().map_err(|_|bad())?;
            let common=v["path"]==name;
            if size>64000||!common&&(text+size>128000||model.len()>=32||!paths::writable(scope,name)){continue}
            selected.extend(line.as_bytes());
            selected.push(0);
            model.push((name,bits[0],common));
            if !common{text+=size}
        }
        let temp=tempfile::Builder::new().prefix("hub-candidate-input-").tempdir().map_err(|_|unavailable())?;
        plan::snapshot::git::extract(&scope.cwd,&selected,temp.path())?;
        for (name,mode,common) in model{
            let bytes=files::read(&temp.path().join(name),64000).ok().flatten().ok_or_else(stale)?;
            let Ok(body)=String::from_utf8(bytes)else{continue};
            if body.contains('\0')||crate::redaction::clean(&body,token)!=body{continue}
            if common{test=Some(body);continue}
            context[name]=json!(body);
            modes.insert(name.to_owned(),mode.to_owned());
        }
        let test=test.ok_or_else(||err(StatusCode::CONFLICT,"검증 파일을 먼저 커밋하고 내용을 확인하세요."))?;
        if modes.is_empty(){return Err(err(StatusCode::CONFLICT,"지정한 작업 범위에 수정할 소스 파일이 없습니다."))}
        let data=Self{files:context,tree,test,modes};
        if !s(&v["path"]).is_empty(){data.original(scope,v)?}
        Ok(data)
    }
}
mod original;
