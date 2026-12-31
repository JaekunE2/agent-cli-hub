use super::*;
mod copy;

impl Plan<'_>{
    pub(super) fn vault(&mut self){
        let before=(self.files.len(),self.bytes);
        let msg=self.scan_vault().unwrap_or_else(|_|{
            self.files.truncate(before.0);
            self.bytes=before.1;
            "제외 · 폴더 링크, 파일 형식 또는 크기를 확인하세요".into()
        });
        self.report.push(format!("공용 자원 · {msg}"));
    }
    fn scan_vault(&mut self)->Result<String,Error>{
        let src=self.source.parent().ok_or(Error::Invalid)?.join("vault");
        let dst=self.target.parent().ok_or(Error::Invalid)?.join("vault");
        for (hub,default) in [(self.source,&src),(self.target,&dst)]{
            if let Some(cfg)=portable::read(&hub.join("config.json"))?{
                if let Some(dir)=cfg["vaultDir"].as_str().filter(|s|!s.is_empty()){
                    if hub.join(dir)==src && hub==self.target{return Ok("이미 같은 저장소에 연결됨".into())}
                    if hub.join(dir)!=*default{return Ok("사용자 지정 경로 · 공통 자원에서 경로를 확인하세요".into())}
                }
            }
        }
        if src==dst{return Ok("같은 저장소 사용 중".into())}
        if !plain(&src)?.is_some_and(|m|m.is_dir()){return Ok("원본 없음".into())}
        if src.starts_with(&dst)||dst.starts_with(&src)||dst.starts_with(self.source)||src.starts_with(self.target){
            return Err(Error::Invalid)
        }
        if plain(&dst)?.is_some_and(|m|!m.is_dir()){return Err(Error::Invalid)}
        let start=self.files.len();
        let mut kept=0;
        for name in ["manifest.json","mcp/servers.json","harness/shared.md","harness/rules","skills"]{
            self.collect_vault(&src,&dst,Path::new(name),&mut kept)?;
        }
        Ok(format!("추가 예정 {}개 파일 · 기존 항목 {kept}개 유지 (MCP 인증 정보 포함 가능)",self.files.len()-start))
    }
}
