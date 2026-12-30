use super::*;
pub(super) struct Input{
    pub id:String,pub mode:String,pub at:Option<usize>,pub size:Option<u64>,pub target:Option<String>,
    pub request:String,pub isolate:bool,pub fields:V
}
impl Input{
    pub fn edit_source(&self)->bool{matches!(self.mode.as_str(),"save"|"rewind-edit")}
    pub fn parse(edit:bool,b:V,remote:bool)->Result<Self>{
        let id=text(&b["id"]);
        if !super::super::files::valid(id){return Err(stale())}
        let mode=if edit{b["mode"].as_str().unwrap_or("fork-edit")}else{"fork"};
        if edit&&!matches!(mode,"fork-edit"|"save"|"rewind-edit"){return Err(stale())}
        let target=b["targetAgent"].as_str().filter(|s|!s.is_empty());
        if target.is_some_and(|a|!matches!(a,"claude"|"codex"|"agy")){return Err(stale())}
        let at=match b.get("atIndex").filter(|v|!v.is_null()){
            Some(n)=>Some(usize::try_from(n.as_u64().ok_or_else(stale)?).map_err(|_|stale())?),
            None if edit=>return Err(stale()),None=>None
        };
        let s=b["text"].as_str().filter(|t|!t.is_empty()).unwrap_or_else(||text(&b["prompt"])).trim();
        if s.len()>320000||edit&&s.is_empty()||s.chars().any(|c|c.is_control()&&!matches!(c,'\r'|'\n'|'\t')){
            return Err(fail("수정하거나 전달할 내용을 확인하세요."))
        }
        let isolate=b["isolateFiles"]==true;
        if matches!(mode,"save"|"rewind-edit")&&(isolate||remote){return Err(fail("원본 편집은 로컬의 기존 작업 폴더에서만 가능합니다."))}
        if b.get("isolateFiles").is_some_and(|v|!v.is_boolean()){return Err(stale())}
        Ok(Self{id:id.into(),mode:mode.into(),at,size:b["sourceSize"].as_u64(),
            target:target.map(Into::into),request:s.into(),isolate,fields:b})
    }
}
