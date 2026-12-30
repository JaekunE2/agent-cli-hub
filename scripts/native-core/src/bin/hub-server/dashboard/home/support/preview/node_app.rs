use super::*;
use std::{
    env,
    fs,
    io::{BufRead, BufReader, ErrorKind, Write},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::mpsc,
    time::{Duration, Instant},
};

const WORKER_JS: &str = r#"const http=require('node:http');
const {pathToFileURL}=require('node:url');
const rl=require('node:readline').createInterface({input:process.stdin,crlfDelay:Infinity});
process.stdin.resume();
process.stdin.once('end',()=>process.exit(0));
process.stdin.once('close',()=>process.exit(0));
rl.once('line',async line=>{
  try{
    const {entry,secret}=JSON.parse(line);
    let app;
    const server=http.createServer(async(req,res)=>{
      if(!app||req.headers['x-preview']!==secret)return res.writeHead(404).end();
      delete req.headers['x-preview'];
      try{await app(req,res);}
      catch(error){
        const name=/^(Type|Reference|Range|Syntax|URI|Eval)Error$/.test(error?.name)?error.name:'Error';
        const stack=String(error?.stack||'').replaceAll('\\','/').split('\n').slice(1);
        const where=stack.map(l=>l.split(entry.replaceAll('\\','/')).at(1)?.match(/^:\d+:\d+/)?.[0]).find(Boolean);
        if(!res.headersSent)res.writeHead(500,{'x-hub-preview-error':name+(where||'')});
        res.end();
      }
    });
    await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
    process.env.PORT=String(server.address().port);
    app=(await import(pathToFileURL(entry).href)).default;
    if(typeof app!=='function')throw Error();
    process.stdout.write(JSON.stringify({port:server.address().port})+'\n');
  }catch(error){
    const reason=['MODULE_NOT_FOUND','ERR_MODULE_NOT_FOUND'].includes(error?.code)?'module':
      error?.name==='SyntaxError'?'syntax':'unknown';
    process.stdout.write(JSON.stringify({failed:true,reason})+'\n');
  }
});"#;

fn is_plain_file(path: &Path) -> bool {
    let Ok(meta) = fs::symlink_metadata(path) else {
        return false;
    };
    if meta.file_type().is_symlink() || !meta.is_file() {
        return false;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x0400 != 0 {
            return false;
        }
    }
    true
}

fn strip_verbatim(path: &Path) -> Result<String> {
    let s = path.to_str().ok_or(IO)?;
    #[cfg(windows)]
    if let Some(p) = s.strip_prefix(r"\\?\UNC\") {
        return Ok(format!(r"\\{p}"));
    }
    Ok(s.strip_prefix(r"\\?\").unwrap_or(s).to_owned())
}

fn is_ident_segment(seg: &str) -> bool {
    !seg.is_empty()
        && seg
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'_' || c == b'-')
}

pub(super) fn managed(root: &Path) -> Result<()> {
    let parent_ok = root
        .parent()
        .and_then(|p| p.file_name())
        .and_then(|n| n.to_str())
        == Some(".hub-worktrees");
    let folder_ok = root
        .file_name()
        .and_then(|n| n.to_str())
        .and_then(|n| n.strip_prefix("task-"))
        .is_some_and(is_ident_segment);
    if !parent_ok || !folder_ok || !is_plain_file(&root.join(".git")) {
        return Err(CONFLICT);
    }
    Ok(())
}

pub(super) fn validate_entry(entry: &str) -> Result<()> {
    if entry.is_empty() || entry.len() > 260 {
        return Err(BAD);
    }
    let mut parts = entry.split('/').peekable();
    while let Some(part) = parts.next() {
        if parts.peek().is_some() {
            if !is_ident_segment(part) {
                return Err(BAD);
            }
        } else {
            let Some((stem, ext)) = part.rsplit_once('.') else {
                return Err(BAD);
            };
            if !is_ident_segment(stem) || !matches!(ext, "js" | "mjs" | "cjs") {
                return Err(BAD);
            }
        }
    }
    Ok(())
}

fn copy_dir_all(src: &Path, dst: &Path) -> Result<()> {
    fs::create_dir(dst).map_err(|_| IO)?;
    for item in fs::read_dir(src).map_err(|_| IO)? {
        let item = item.map_err(|_| IO)?;
        let from = item.path();
        let to = dst.join(item.file_name());
        let meta = fs::symlink_metadata(&from).map_err(|_| IO)?;
        if meta.file_type().is_symlink() {
            return Err(BAD);
        } else if meta.is_dir() {
            copy_dir_all(&from, &to)?;
        } else if meta.is_file() {
            fs::copy(&from, &to).map_err(|_| IO)?;
        }
    }
    Ok(())
}

pub(super) fn install(root: &Path) -> Result<()> {
    managed(root)?;
    let modules = root.join("node_modules");
    match fs::symlink_metadata(&modules) {
        Err(e) if e.kind() == ErrorKind::NotFound => {}
        Ok(_) => return Err(CONFLICT),
        Err(_) => return Err(IO),
    }
    for name in ["package.json", "package-lock.json"] {
        if !is_plain_file(&root.join(name)) {
            return Err(BAD);
        }
    }
    let tmp = tempfile::tempdir().map_err(|_| IO)?;
    for name in ["package.json", "package-lock.json"] {
        fs::copy(root.join(name), tmp.path().join(name)).map_err(|_| IO)?;
    }
    let lock_bytes = fs::read(tmp.path().join("package-lock.json")).map_err(|_| IO)?;
    let locked: V =
        serde_json::from_slice(lock_bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&lock_bytes))
            .map_err(|_| BAD)?;
    let packages = locked.get("packages").and_then(V::as_object).ok_or(BAD)?;
    for pkg in packages.values() {
        if pkg["link"] == true {
            return Err(BAD);
        }
        if pkg.get("resolved").is_some_and(|v| {
            !v.is_null()
                && v.as_str()
                    .is_none_or(|s| !s.starts_with("https://registry.npmjs.org/"))
        }) {
            return Err(BAD);
        }
    }
    #[cfg(windows)]
    let mut cmd = {
        use std::os::windows::process::CommandExt;
        let mut c = Command::new("cmd");
        c.args([
            "/C",
            "npm.cmd",
            "ci",
            "--ignore-scripts",
            "--no-audit",
            "--no-fund",
            "--registry=https://registry.npmjs.org/",
        ]);
        c.creation_flags(0x0800_0000);
        c
    };
    #[cfg(not(windows))]
    let mut cmd = {
        let mut c = Command::new("npm");
        c.args([
            "ci",
            "--ignore-scripts",
            "--no-audit",
            "--no-fund",
            "--registry=https://registry.npmjs.org/",
        ]);
        c
    };
    cmd.current_dir(tmp.path())
        .env_clear()
        .env("TEMP", tmp.path())
        .env("TMP", tmp.path())
        .env("HOME", tmp.path())
        .env("USERPROFILE", tmp.path())
        .env("npm_config_userconfig", tmp.path().join("empty.npmrc"))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    if let Some(p) = env::var_os("PATH") {
        cmd.env("PATH", p);
    }
    #[cfg(windows)]
    if let Some(sr) = env::var_os("SystemRoot") {
        cmd.env("SystemRoot", sr);
    }
    let mut child = cmd.spawn().map_err(|_| IO)?;
    let start = Instant::now();
    let status = loop {
        match child.try_wait().map_err(|_| IO)? {
            Some(s) => break s,
            None if start.elapsed() >= Duration::from_secs(120) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(IO);
            }
            None => std::thread::sleep(Duration::from_millis(100)),
        }
    };
    if !status.success() {
        return Err(IO);
    }
    match fs::symlink_metadata(&modules) {
        Err(e) if e.kind() == ErrorKind::NotFound => {}
        Ok(_) => return Err(CONFLICT),
        Err(_) => return Err(IO),
    }
    let built = tmp.path().join("node_modules");
    if built.is_dir() {
        copy_dir_all(&built, &modules)?;
    }
    Ok(())
}

pub(super) struct NodeWorker {
    child: Child,
    _data: tempfile::TempDir,
    pub origin: String,
    pub port: u16,
    pub secret: String,
    pub entry: String,
    pub root: PathBuf,
}

impl Drop for NodeWorker {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl NodeWorker {
    pub(super) fn start(root: &Path, entry: &str) -> Result<Self> {
        managed(root)?;
        validate_entry(entry)?;
        let file = root.join(entry);
        if !is_plain_file(&file) {
            return Err(CONFLICT);
        }
        let canon_root = fs::canonicalize(root).map_err(|_| CONFLICT)?;
        let canon_file = fs::canonicalize(&file).map_err(|_| CONFLICT)?;
        let mut expected = canon_root;
        for part in entry.split('/') {
            expected.push(part);
        }
        if canon_file != expected {
            return Err(CONFLICT);
        }
        let entry_path = strip_verbatim(&canon_file)?;
        let app_env = site::plan::env(root)?;
        let secret = crate::auth::random().map_err(|_| IO)?;
        let data = tempfile::tempdir().map_err(|_| IO)?;
        let db_url = format!("file:{}", data.path().join("preview.sqlite").display());
        let mut cmd = Command::new("node");
        cmd.args(["-e", WORKER_JS])
            .current_dir(root)
            .env_clear()
            .envs(app_env)
            .env("NODE_ENV", "test")
            .env("HOST", "127.0.0.1")
            .env("PORT", "0")
            .env("HUB_DATA_DIR", data.path())
            .env("DATABASE_URL", db_url)
            .env("TEMP", data.path())
            .env("TMP", data.path())
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        if let Some(p) = env::var_os("PATH") {
            cmd.env("PATH", p);
        }
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            if let Some(sr) = env::var_os("SystemRoot") {
                cmd.env("SystemRoot", sr);
            }
            cmd.creation_flags(0x0800_0000);
        }
        let mut child = cmd.spawn().map_err(|_| IO)?;
        let init = format!("{}\n", json!({"entry": entry_path, "secret": secret}));
        if child
            .stdin
            .as_mut()
            .ok_or(IO)?
            .write_all(init.as_bytes())
            .and_then(|()| child.stdin.as_mut().ok_or(std::io::Error::other("stdin")).and_then(Write::flush))
            .is_err()
        {
            let _ = child.kill();
            let _ = child.wait();
            return Err(CONFLICT);
        }
        let stdout = child.stdout.take().ok_or(IO)?;
        let (tx, rx) = mpsc::sync_channel(1);
        std::thread::spawn(move || {
            let mut line = String::new();
            let mut reader = BufReader::new(stdout);
            let res = reader.read_line(&mut line).ok().filter(|&n| n > 0).map(|_| line);
            let _ = tx.send(res);
        });
        let line = match rx.recv_timeout(Duration::from_millis(8500)) {
            Ok(Some(l)) => l,
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(CONFLICT);
            }
        };
        let msg: V = match serde_json::from_str(line.trim()) {
            Ok(v) => v,
            Err(_) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(CONFLICT);
            }
        };
        let Some(port) = msg["port"]
            .as_u64()
            .filter(|&p| (1024..=65535).contains(&p))
            .map(|p| p as u16)
        else {
            let _ = child.kill();
            let _ = child.wait();
            return Err(CONFLICT);
        };
        Ok(Self {
            child,
            _data: data,
            origin: format!("http://127.0.0.1:{port}"),
            port,
            secret,
            entry: entry.to_owned(),
            root: root.to_owned(),
        })
    }

    pub(super) fn restart(&mut self) -> Result<()> {
        let next = Self::start(&self.root, &self.entry)?;
        *self = next;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn managed_checks_worktree_layout() {
        let tmp = tempfile::tempdir().unwrap();
        let normal = tmp.path().join("project");
        fs::create_dir(&normal).unwrap();
        fs::write(normal.join(".git"), "gitdir: ../.git/worktrees/x\n").unwrap();
        assert_eq!(managed(&normal), Err(CONFLICT));

        let wt_parent = tmp.path().join(".hub-worktrees");
        fs::create_dir(&wt_parent).unwrap();

        let bad_name = wt_parent.join("other");
        fs::create_dir(&bad_name).unwrap();
        fs::write(bad_name.join(".git"), "gitdir: x\n").unwrap();
        assert_eq!(managed(&bad_name), Err(CONFLICT));

        let git_dir = wt_parent.join("task-dirgit");
        fs::create_dir_all(git_dir.join(".git")).unwrap();
        assert_eq!(managed(&git_dir), Err(CONFLICT));

        let valid = wt_parent.join("task-abc_123");
        fs::create_dir(&valid).unwrap();
        fs::write(valid.join(".git"), "gitdir: x\n").unwrap();
        assert!(managed(&valid).is_ok());
    }

    #[test]
    fn validate_entry_cases() {
        for ok in ["app.js", "app.mjs", "app.cjs", "src/server.mjs", "a-1/b_2/index.js"] {
            assert!(validate_entry(ok).is_ok(), "expected valid: {ok}");
        }
        let too_long = format!("{}.js", "a".repeat(258));
        for bad in [
            "",
            "../app.js",
            "/app.js",
            "app.html",
            "app.ts",
            "a/b/../c.js",
            "a b.js",
            "app.min.js",
            "src\\app.js",
            too_long.as_str(),
        ] {
            assert_eq!(validate_entry(bad), Err(BAD), "expected invalid: {bad}");
        }
    }

    #[test]
    fn install_rejects_existing_node_modules_and_bad_lockfile() {
        let tmp = tempfile::tempdir().unwrap();
        let wt = tmp.path().join(".hub-worktrees").join("task-inst");
        fs::create_dir_all(&wt).unwrap();
        fs::write(wt.join(".git"), "gitdir: x\n").unwrap();
        fs::write(wt.join("package.json"), r#"{"name":"x","version":"1.0.0"}"#).unwrap();

        fs::create_dir(wt.join("node_modules")).unwrap();
        assert_eq!(install(&wt), Err(CONFLICT));
        fs::remove_dir(wt.join("node_modules")).unwrap();

        fs::write(
            wt.join("package-lock.json"),
            r#"{"lockfileVersion":3,"packages":{"node_modules/evil":{"resolved":"https://evil.example/evil.tgz"}}}"#,
        )
        .unwrap();
        assert_eq!(install(&wt), Err(BAD));

        fs::write(
            wt.join("package-lock.json"),
            r#"{"lockfileVersion":3,"packages":{"node_modules/lnk":{"link":true}}}"#,
        )
        .unwrap();
        assert_eq!(install(&wt), Err(BAD));
    }
}
