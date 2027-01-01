use super::*;
use runtime::Job;
mod workspace;
mod vault;
mod mcp;
mod resources;
mod schema;
mod scrub;
mod sessions;
mod rejected;
mod changes;
pub(crate) mod risk;
pub(super) mod code_mode;
pub use schema::schemas;
const BLOCKED:Fail = (Code::FORBIDDEN,"이 대화에서는 승인된 읽기 도구만 사용할 수 있습니다. 파일 변경과 명령 실행은 차단했습니다.");
const INVALID:Fail = (Code::BAD_REQUEST,"읽기 도구의 요청 경로 또는 인자를 확인하세요.");

pub(super) fn read_only(root:&str,paths:&[String])->Result<V>{
    if paths.len()>4||paths.iter().any(|s|s.is_empty()||s.len()>1024||std::path::Path::new(s).is_absolute()){
        return Err(INVALID)
    }
    workspace::run(&[root.to_owned()],"read_files",&json!({"paths":paths,"max_lines":40}))
}

pub struct Scope {
    enabled: bool,
    review:Option<watch::Receiver<bool>>,
    commands:Option<watch::Receiver<bool>>,
    files_only: bool,
    remote: bool,
    token: String,
    id: String,
    cwd: String,
    roots: Vec<String>,
    known: std::collections::HashSet<String>,
    count: usize,
    vault:Option<vault::Catalog>,
    mcp:Option<mcp::Control>,
}
impl Scope {
    pub fn new(h: &Hub,c: &V,remote: bool,enabled: bool) -> Self {
        let cwd = text(&c["cwd"]).to_owned();
        let mut roots = vec![cwd.clone()];
        let files_only=c["projectReadOnly"]==true || rows(&c["messages"]).last().is_some_and(|m|m["origin"]=="operator");
        if !files_only {roots.extend(rows(&c["workspaceDirs"]).iter().take(8).map(|v|text(v).to_owned()))}
        let last = rows(&c["messages"]).last().map_or("",|m|text(&m["text"]));
        Self{enabled,files_only,remote,review:None,commands:None,token:h.auth.token.clone(),id:text(&c["id"]).to_owned(),cwd,roots,
            known:sessions::explicit(last),count:0,vault:None,mcp:None}
    }
    pub fn restricted(&self)->bool{self.remote||self.files_only||!self.enabled}
    pub fn limit(&self)->usize{if self.restricted(){16}else{256}}
    pub fn schemas(&self)->Vec<V>{
        let mut list=schemas(self.files_only);
        if self.mcp.is_some(){mcp::schemas(&mut list)}
        changes::schemas(&mut list,self);
        if self.vault.is_some(){
            list.push(json!({"type":"function","function":{"name":"read_vault_skill",
                "parameters":schema::parameters("read_vault_skill")}}))
        }
        list
    }
    pub async fn run(&mut self,job: &Arc<Job>,call: &V) -> Result<String> {
        self.count += 1;
        if !self.enabled || self.count > self.limit() {return Err(BLOCKED)}
        let f = &call["function"];
        let name = match text(&f["name"]){
            "list_directory"=>"list_dir",
            "read_text_file"=>"read_file",
            "create_directory"=>"make_dir",
            "write_text_file"=>"write_file",
            "execute_command"=>"run_command",
            "delete"=>"delete_path",
            name=>name,
        };
        let review=match name{
            "edit_file"|"write_file"|"delete_path"|"apply_patch"|"make_dir"=>self.review.as_ref(),
            "run_command"|"exec"=>self.commands.as_ref(),
            _=>None,
        };
        if let Some(stop)=review{
            return changes::run(job,stop.clone(),&self.token,name,text(&f["arguments"])).await
        }
        if mcp::matches(name)&&self.mcp.is_some(){
            let key=if name=="list_mcp_tools"{name}else{"call_mcp_tool"};
            job.tool(key,"running")?;
            let v=self.mcp.as_mut().ok_or(BLOCKED)?.run(job,&self.token,name,text(&f["arguments"])).await;
            if let Err(e)=&v{job.rejected(key,"access",e.1)?}else{job.tool(key,"done")?}
            return Ok(scrub::result(v?,&self.token))
        }
        if self.files_only && !schema::permitted(name) || name=="read_vault_skill" && self.vault.is_none(){
            return rejected::reject(self,job,name,&f["arguments"]).await
        }
        let Some(spec)=schema::parameters(name)else{return rejected::reject(self,job,name,&f["arguments"]).await};
        let args = serde_json::from_str(text(&f["arguments"])).map_err(|_| INVALID)?;
        let args = tool_args::prepare(name,args,&spec).map_err(|_| INVALID)?;
        job.tool(name,"running")?;
        let result = if name=="read_vault_skill" {
            self.vault.as_ref().ok_or(BLOCKED)?.read(args).await
        }else if name.starts_with("hub_") {
            sessions::run(self,name,args).await
        } else {
            let roots = self.roots.clone();
            let tool = name.to_owned();
            spawn_blocking(move||workspace::run(&roots,&tool,&args)).await.map_err(|_|IO)?
        };
        if let Err(e)=&result{job.rejected(name,"access",e.1)?}else{job.tool(name,"done")?}
        Ok(scrub::result(result?,&self.token))
    }
}
