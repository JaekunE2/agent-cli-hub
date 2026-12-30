use super::*;
mod target;
mod source;
pub(super) mod version;
pub(super) struct Draft{
    pub p:V,pub parent:V,pub goal:String,pub target:V,pub review:bool,pub old:Vec<V>,
    pub auto:bool,pub options:Vec<String>,pub left:V,pub size:String,pub cwd:String,pub commit:String,pub remote:bool,pub ref_version:String
}
impl Draft{
    pub fn new(b:&V,sub:bool,remote:bool)->Result<Self>{
        let id=text(&b["projectId"]);
        let p=if id.is_empty(){
            if remote||sub{return Err(bad())}
            let mut own=view::pick(b,"name agent cwd goal autoModel");
            settings::choice(&mut own,b,false).ok_or_else(bad)?;
            settings::apply(&mut own,b).ok_or_else(bad)?;
            own
        }else{existing(id).ok_or_else(stale)?};
        let parent=if sub{
            let t=rows(&p["tasks"]).iter().find(|t|t["id"]==b["taskId"])
                .ok_or_else(||fail(StatusCode::NOT_FOUND,"프로젝트 작업을 찾을 수 없습니다."))?;
            if !remote&&b.get("expectedPlanner").is_some_and(|v|*v!=p["execution"]["plan"]){return Err(stale())}
            t.clone()
        }else{V::Null};
        let goal=if sub{text(&p["goal"])}else{text(&b["goal"])}.trim().to_owned();
        let name=text(&p["name"]).trim();
        let size=if sub{"detailed"}else{b["taskSize"].as_str().unwrap_or("auto")};
        if !matches!(size,"single"|"parallel"|"auto"|"detailed")||!sub&&goal.is_empty()||
            goal.encode_utf16().count()>6000||name.is_empty()||name.encode_utf16().count()>120{return Err(bad())}
        let (cwd,commit,review,old)=source::read(&p,b,&parent,remote)?;
        let target=target::select(&p,&parent,b,remote)?;
        let auto=p["autoModel"]==true&&!p["execution"]["card"].is_object()&&
            matches!(text(&p["agent"]),"codex"|"claude"|"agy")&&target::inherit(&p,&parent);
        let (options,left)=if auto{
            options::choices::catalog(text(&p["agent"]),target::account(&p))
        }else{(vec![],V::Null)};
        let ref_version=if sub{text(&parent["version"])}else if !text(&b["sourceVersion"]).is_empty(){
            text(&b["sourceVersion"])
        }else{text(&b["projectVersion"])}.to_owned();
        Ok(Self{p,parent,goal,target,review,old,auto,options,left,size:size.into(),cwd,commit,remote,ref_version})
    }
    pub fn max(&self)->usize{
        if self.parent.is_object(){return 12}
        match self.size.as_str(){"single"=>1,"detailed"=>32,_=>12}
    }
}
