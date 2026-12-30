use super::*;
impl Run<'_>{
    pub(super) fn required(&mut self,root:&Path,m:&V,p:&inspect::Profile)->R<()>{
        let mut required=std::collections::BTreeSet::new();
        for (n,cfg) in m["skills"].as_object().into_iter().flatten(){
            if !valid(n){return Err(IO)}
            let dest=root.join("skills").join(n);
            let selected=enabled(cfg,self.cli);
            let ready=selected&&p.dirs.iter().any(|d|inspect::slot(&d.join(n),&dest)=="linked")
                &&crate::history::files::plain(&dest.join("SKILL.md")).is_some_and(|v|v.is_file());
            let status=if ready{""}else if cfg["enabled"]==false{"disabled"}
                else if !selected{"unsupported-target"}else{"missing"};
            self.mark(format!("skill:{n}"),status);
            if !selected||cfg["requiredMcps"].is_null(){continue}
            for id in cfg["requiredMcps"].as_array().ok_or(BLOCK)?{
                if !ready{self.blocked=true}
                required.insert(id.as_str().filter(|n|valid(n)).ok_or(BLOCK)?);
            }
        }
        if required.is_empty(){return Ok(())}
        let configs=object(root.join("mcp/servers.json"))?.1;
        for n in required{
            let cfg=&configs[n];
            let reason=if !cfg.is_object(){"mcp-missing"}
            else if cfg["enabled"]==false{"mcp-disabled"}
            else if !enabled(cfg,self.cli)||cfg["cliOnly"]==true&&cfg["source"]!=self.cli{"mcp-unsupported"}
            else if s(cfg,"command").is_empty()&&s(cfg,"url").is_empty(){"mcp-invalid"}
            else if p.servers.get(n).is_none_or(|v|v["enabled"]==false||mcp::endpoint(v)!=mcp::endpoint(cfg)){"mcp-config-changed"}
            else if mcp::probe::previous(root,n,cfg).is_some_and(|v|v["ok"]==false){"mcp-unreachable"}
            else{""};
            self.blocked|=!reason.is_empty();
            self.mark(format!("mcp:{n}"),reason);
        }
        Ok(())
    }
}
