use super::*;
impl Run<'_>{
    pub(super) fn guide(&mut self,root:&Path,m:&V,p:&inspect::Profile)->R<()>{
        let dir=root.join("harness");
        let shared=text(&dir.join("shared.md"))?.unwrap_or_default();
        let normalized=p.harness_body.replace("\r\n","\n");
        let profile=normalized.split_once("<!-- hub-vault:begin -->")
            .and_then(|(_,v)|v.split_once("<!-- hub-vault:end -->")).map(|(s,_)|s.trim()).unwrap_or_default();
        if !shared.trim().is_empty(){
            let configured=profile.starts_with(&shared.trim().replace("\r\n","\n"));
            self.mark("shared".into(),if configured{""}else{"sync-failed"});
        }
        let headings=profile.lines().filter_map(|l|l.strip_prefix("## [규칙: ")?.strip_suffix(']'))
            .collect::<std::collections::HashSet<_>>();
        for (n,cfg) in m["rules"].as_object().into_iter().flatten(){
            if !valid(n)||!rule(n){continue}
            let state=if cfg["enabled"]==false{"disabled"}else if !enabled(cfg,self.cli){"unsupported-target"}
                else if headings.contains(n.as_str()){""}else{"missing"};
            self.mark(format!("rule:{n}"),state);
        }
        Ok(())
    }
}
