use super::*;
pub(super) struct Scope{
    root:Option<PathBuf>,downloads:Option<PathBuf>,since:u64,until:u64,
}
pub(super) fn stamp(v:&V)->Option<u64>{
    v.as_u64().or_else(||chrono::DateTime::parse_from_rfc3339(v.as_str()?).ok()?.timestamp_millis().try_into().ok())
}
impl Scope{
    pub(super) fn from(doc:&V)->Self{
        let homes:Vec<_>=["USERPROFILE","HOME"].iter().filter_map(|k|files::absolute(&std::env::var(k).ok()?).ok()).collect();
        let root=files::absolute(text(&doc["cwd"])).ok().filter(|r|r.parent().is_some()&&
            !homes.iter().any(|p|p.ancestors().any(|a|same(&a.to_string_lossy(),&r.to_string_lossy()))));
        let downloads=homes.first().map(|p|p.join("Downloads"));
        let mut times=rows(&doc["messages"]).iter().filter_map(|m|stamp(&m["ts"])).filter(|t|*t>0);
        let since=times.next().unwrap_or(0);
        let until=times.max().unwrap_or(since).max(since);
        Self{root,downloads,since,until}
    }
    pub(super) fn path(&self,raw:&str)->Option<(PathBuf,bool)>{
        let raw=raw.split(" \"").next()?.split(" '").next()?.split(['?','#']).next()?.trim();
        let raw=if raw.get(..8).is_some_and(|s|s.eq_ignore_ascii_case("file:///")){&raw[8..]}else{raw};
        let decoded=percent_encoding::percent_decode_str(raw).decode_utf8().ok()?;
        let value=decoded.strip_prefix('/').filter(|p|p.as_bytes().get(1)==Some(&b':')).unwrap_or(&decoded);
        self.output(value)
    }
    pub(super) fn output(&self,value:&str)->Option<(PathBuf,bool)>{
        if value.is_empty()||value.starts_with(['\\','/'])||value.contains("://"){return None}
        let full=if Path::new(value).is_absolute(){PathBuf::from(value)}else{self.root.as_ref()?.join(value)};
        let p=metadata::safe(full.to_str()?).ok()?;
        let inside=|root:&PathBuf|p.starts_with(root)&&p!=*root;
        let download=self.downloads.as_ref().is_some_and(inside);
        if !download&&!self.root.as_ref().is_some_and(inside){return None}
        if !crate::code::snapshot_path(&p)||p.iter().any(|n|n.eq_ignore_ascii_case("node_modules")){return None}
        let fresh=download||matches!(&*metadata::ext(&p),"odt"|"parquet");
        Some((p,fresh))
    }
    pub(super) fn recent(&self,info:&V)->bool{
        self.since!=0&&info["createdAt"].as_u64().is_some_and(|t|
            (self.since.saturating_sub(5000)..=self.until.saturating_add(30000)).contains(&t))
    }
}
