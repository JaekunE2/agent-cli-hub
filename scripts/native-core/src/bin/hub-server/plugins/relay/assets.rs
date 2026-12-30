use std::{borrow::Cow,sync::LazyLock};
use regex::Regex;

pub(crate) fn allowed(path:&str)->bool{
    if path.starts_with("/plugins/web-apps/"){return path=="/plugins/web-apps/ui.js"}
    !path.starts_with("/plugins/")||["requests","drives","mobile-web","web-apps"].iter()
        .any(|id|path.strip_prefix("/plugins/").and_then(|p|p.split_once('/')).is_some_and(|(p,_)|p==*id))
}

pub(crate) fn filter(html:&str)->Cow<'_,str>{
    static PLUGINS:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r#"<script\s+src="(/plugins/[^"?#]+\.js)(?:\?[^"]*)?"\s*></script>"#
    ).unwrap());
    PLUGINS.replace_all(html,|m:&regex::Captures|if allowed(&m[1]){m[0].to_owned()}else{String::new()})
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn local_scripts_stay_local(){
        let html=r#"<script src="/plugins/pickle/ui.js?v=1"></script><script src="/plugins/drives/ui.js"></script>"#;
        assert_eq!(filter(html),r#"<script src="/plugins/drives/ui.js"></script>"#);
        assert!(!allowed("/plugins/hub-cleanup/ui.js"));
        assert!(allowed("/plugins/mobile-web/sw.js"));
    }
}
