use super::*;
impl Store{
    pub(super) fn relocate(mut self,b:&V)->Output{
        if b.get("expected")!=Some(&json!(self.root)){return Err("저장소가 변경됐습니다. 새로고침하세요.".into())}
        let reset=b["reset"]==true;
        let target=if reset{self.base.clone()}else if b.get("parent")==Some(&V::Null){None}else{
            let p=files::absolute(text(&b["parent"]))?;
            if !files::directory(&p)?{return Err("기존 로컬 폴더를 선택하세요.".into())}
            Some(if p.ends_with("Project Memory"){p}else{p.join("Project Memory")})
        };
        let mut count=0;
        files::ensure(self.config.parent().ok_or(BAD)?)?;
        if let Some(dest)=&target{
            if let Some(src)=&self.root{
                let from=PathBuf::from(norm(src));
                let to=PathBuf::from(norm(dest));
                if from!=to&&(from.starts_with(&to)||to.starts_with(&from)){
                    return Err("현재 저장소 내부 또는 상위 저장소로 변경할 수 없습니다.".into())
                }
                if from!=to&&b["transfer"]==true&&files::directory(src)?{
                    count=transfer::copy(src,dest,&self.key)
                        .map_err(|_|"이전 실패 · 파일 충돌 또는 접근 오류입니다. 기존 연결을 유지합니다.")?;
                }
            }
            files::ensure(dest)?;
        }
        if reset{self.cfg.as_object_mut().ok_or(BAD)?.remove(&self.key);}
        else{self.cfg[&self.key]=json!(target)}
        let body=self.cfg.to_string();
        if body.len()>1<<20{return Err(BAD.into())}
        if let Some(original)=self.original{files::edit(&self.config,body.as_bytes(),&original)?}
        else{files::create(&self.config,body.as_bytes())?}
        Ok(json!({"root":target,"count":count}))
    }
}
