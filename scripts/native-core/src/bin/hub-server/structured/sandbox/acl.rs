use std::{
    collections::BTreeMap,
    path::{Component, Path, PathBuf},
};

#[derive(Clone, Debug)]
pub struct AclBoundary {
    enabled: bool,
    workspace_roots: Vec<PathBuf>,
    temp_root: Option<PathBuf>,
}

impl AclBoundary {
    #[allow(dead_code)]
    pub fn new(enabled: bool, workspace_roots: Vec<PathBuf>, temp_root: Option<PathBuf>) -> Self {
        Self {
            enabled,
            workspace_roots,
            temp_root,
        }
    }

    #[allow(dead_code)]
    pub fn from_settings(workspace_roots: Vec<PathBuf>) -> Self {
        let enabled = crate::local_llm::settings::omh_flags().windows_acl_sandbox;
        Self {
            enabled,
            workspace_roots,
            temp_root: Some(std::env::temp_dir()),
        }
    }

    #[allow(dead_code)]
    pub fn is_enabled(&self) -> bool {
        self.enabled
    }

    #[allow(dead_code)]
    pub fn is_path_allowed(&self, candidate: &Path) -> bool {
        if !self.enabled {
            return true;
        }
        if candidate.as_os_str().is_empty() {
            return false;
        }
        // Reject parent directory traversal components when enforcing boundary.
        if candidate.components().any(|c| matches!(c, Component::ParentDir)) {
            return false;
        }
        let candidate_norm = normalize_path(candidate);
        self.all_roots()
            .into_iter()
            .any(|root| path_within_root(&candidate_norm, &normalize_path(root)))
    }

    fn all_roots(&self) -> Vec<&Path> {
        let mut roots: Vec<&Path> = self.workspace_roots.iter().map(PathBuf::as_path).collect();
        if let Some(temp) = &self.temp_root {
            roots.push(temp.as_path());
        }
        roots
    }

    pub fn is_secret_env_key(key: &str) -> bool {
        let upper = key.trim().to_ascii_uppercase();
        if upper.is_empty() {
            return false;
        }
        upper.contains("TOKEN")
            || upper.contains("SECRET")
            || upper.contains("PASSWORD")
            || upper.contains("PASSWD")
            || upper.contains("API_KEY")
            || upper.contains("APIKEY")
            || upper == "KEY"
            || upper.ends_with("_KEY")
            || upper.starts_with("KEY_")
            || upper.contains("_KEY_")
    }

    #[allow(dead_code)]
    pub fn filter_env(&self, vars: &[(String, String)]) -> Vec<(String, String)> {
        if !self.enabled {
            return vars.to_vec();
        }
        vars.iter()
            .filter(|(k, _)| !Self::is_secret_env_key(k))
            .cloned()
            .collect()
    }

    #[allow(dead_code)]
    pub fn filter_env_map(&self, vars: &BTreeMap<String, String>) -> BTreeMap<String, String> {
        if !self.enabled {
            return vars.clone();
        }
        vars.iter()
            .filter(|(k, _)| !Self::is_secret_env_key(k))
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect()
    }
}

fn strip_verbatim_prefix(path: PathBuf) -> PathBuf {
    #[cfg(windows)]
    {
        let s = path.to_string_lossy();
        if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
            return PathBuf::from(format!(r"\\{rest}"));
        }
        if let Some(rest) = s.strip_prefix(r"\\?\") {
            return PathBuf::from(rest);
        }
    }
    path
}

fn normalize_path(path: &Path) -> PathBuf {
    if let Ok(canon) = std::fs::canonicalize(path) {
        return strip_verbatim_prefix(canon);
    }
    let mut tail = Vec::new();
    let mut cursor = path;
    while !cursor.as_os_str().is_empty() && !cursor.exists() {
        let Some(name) = cursor.file_name() else { break };
        tail.push(name.to_os_string());
        match cursor.parent() {
            Some(parent) => cursor = parent,
            None => break,
        }
    }
    let mut base = if cursor.exists() {
        std::fs::canonicalize(cursor)
            .map(strip_verbatim_prefix)
            .unwrap_or_else(|_| cursor.to_path_buf())
    } else {
        let mut out = PathBuf::new();
        for comp in path.components() {
            match comp {
                Component::CurDir => {}
                other => out.push(other.as_os_str()),
            }
        }
        return strip_verbatim_prefix(out);
    };
    for part in tail.into_iter().rev() {
        base.push(part);
    }
    base
}

fn component_eq(a: Component<'_>, b: Component<'_>) -> bool {
    if cfg!(windows) {
        a.as_os_str()
            .to_string_lossy()
            .eq_ignore_ascii_case(&b.as_os_str().to_string_lossy())
    } else {
        a.as_os_str() == b.as_os_str()
    }
}

fn path_within_root(candidate: &Path, root: &Path) -> bool {
    if root.as_os_str().is_empty() {
        return false;
    }
    let mut c_iter = candidate.components();
    for r_comp in root.components() {
        match c_iter.next() {
            Some(c_comp) if component_eq(c_comp, r_comp) => {}
            _ => return false,
        }
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn disabled_boundary_is_strictly_noop() {
        let acl = AclBoundary::new(false, vec![], None);
        assert!(acl.is_path_allowed(Path::new(r"C:\Windows\System32\cmd.exe")));
        let env = vec![
            ("PATH".to_owned(), "bin".to_owned()),
            ("HUB_TOKEN".to_owned(), "secret".to_owned()),
        ];
        assert_eq!(acl.filter_env(&env), env);
    }

    #[test]
    fn enabled_boundary_restricts_paths_to_workspace_and_temp() {
        let ws = tempfile::tempdir().unwrap();
        let tmp = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        let inside = ws.path().join("src").join("main.rs");
        let inside_tmp = tmp.path().join("scratch.txt");
        let outside = other.path().join("secret.txt");
        let traversal = ws.path().join("..").join("escape.txt");

        let acl = AclBoundary::new(
            true,
            vec![ws.path().to_path_buf()],
            Some(tmp.path().to_path_buf()),
        );
        assert!(acl.is_path_allowed(&inside));
        assert!(acl.is_path_allowed(&inside_tmp));
        assert!(!acl.is_path_allowed(&outside));
        assert!(!acl.is_path_allowed(&traversal));
        assert!(!acl.is_path_allowed(Path::new("")));
    }

    #[test]
    fn enabled_boundary_filters_secret_env_vars() {
        let acl = AclBoundary::new(true, vec![], None);
        let env = vec![
            ("PATH".to_owned(), "ok".to_owned()),
            ("TEMP".to_owned(), "ok".to_owned()),
            ("HUB_TOKEN".to_owned(), "nope".to_owned()),
            ("OPENAI_API_KEY".to_owned(), "nope".to_owned()),
            ("DB_PASSWORD".to_owned(), "nope".to_owned()),
            ("APP_SECRET".to_owned(), "nope".to_owned()),
            ("SIGNING_KEY".to_owned(), "nope".to_owned()),
            ("KEY".to_owned(), "nope".to_owned()),
        ];
        let filtered = acl.filter_env(&env);
        assert_eq!(
            filtered,
            vec![
                ("PATH".to_owned(), "ok".to_owned()),
                ("TEMP".to_owned(), "ok".to_owned()),
            ]
        );
    }
}
