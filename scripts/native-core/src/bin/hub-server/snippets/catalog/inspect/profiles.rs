use super::*;
mod servers;
pub use servers::parse;
pub struct Profile{
    pub label:&'static str,pub dirs:Vec<PathBuf>,pub mcp:PathBuf,pub harness:PathBuf,
    pub rules:Option<PathBuf>,pub servers:std::collections::BTreeMap<String,V>,
    pub harness_body:String,pub scanned:bool,
}
impl Profile{
    pub fn load(cli:&str)->R<Self>{Self::for_env(cli,&V::Null)}
    pub fn for_env(cli:&str,env:&V)->R<Self>{
        let home=std::env::var_os(if cfg!(windows){"USERPROFILE"}else{"HOME"})
            .map(PathBuf::from).filter(|p|p.is_absolute()).ok_or(IO)?;
        let (label,dirs,mcp,harness,rules)=match cli{
            "claude"=>("Claude Code",vec![".claude/skills"],".claude.json",".claude/CLAUDE.md",None),
            "codex"=>("Codex CLI",vec![".codex/skills"],".codex/config.toml",".codex/AGENTS.md",Some(".codex/rules")),
            "agy"=>("Antigravity",vec![".gemini/antigravity-cli/skills",".gemini/antigravity/skills",
                ".gemini/config/skills"],".gemini/config/mcp_config.json",".gemini/GEMINI.md",Some(".gemini/config/rules")),
            _=>return Err(BAD),
        };
        let mut dirs=dirs.iter().map(|d|home.join(d)).collect();
        let (mut mcp,mut harness)=(home.join(mcp),home.join(harness));
        if matches!(cli,"codex"|"claude"){
            let base=s(env,if cli=="codex"{"CODEX_HOME"}else{"CLAUDE_CONFIG_DIR"});
            if !base.is_empty(){
                let base=files::absolute(base).map_err(|_|IO)?;
                dirs=vec![base.join("skills")];
                mcp=base.join(if cli=="codex"{"config.toml"}else{".claude.json"});
                harness=base.join(if cli=="codex"{"AGENTS.md"}else{"CLAUDE.md"});
            }
        }
        let mut servers=std::collections::BTreeMap::new();
        let mut scanned=servers::load(&mcp,cli,&mut servers);
        if cli=="agy"{scanned|=servers::load(&home.join(".gemini/antigravity/mcp_config.json"),cli,&mut servers)}
        let mut body=text(&harness).ok().flatten().unwrap_or_default();
        if cli=="agy"&&body.is_empty(){
            body=text(&home.join(".gemini/config/rules/hub-vault-harness.md")).ok().flatten().unwrap_or_default()
        }
        Ok(Self{label,dirs,mcp,harness,
            rules:rules.map(|p|home.join(p)),servers,harness_body:body,scanned})
    }
    pub fn summary(&self,cli:&str)->V{
        let dirs=self.dirs.iter().any(|p|files::directory(p).unwrap_or(false));
        let harness=!self.harness_body.is_empty()||self.harness.is_file();
        json!({"cli":cli,"label":self.label,"skillDirs":self.dirs,"skillDir":self.dirs[0],
            "mcpFile":self.mcp,"harnessFile":self.harness,"hasHarness":harness,
            "scannedSkills":dirs,"scannedMcp":self.scanned,"searchable":dirs||self.scanned||harness})
    }
}
