use super::*;

mod perf;
pub(crate) use perf::context;
pub(crate) static WRITE: std::sync::Mutex<()> = std::sync::Mutex::new(());
const FLAGS: &str = "data/local-llm-settings.json";
const PERF: &str = "data/local-llm-perf.json";

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) struct OmhFlags {
    pub windows_acl_sandbox: bool,
    pub spill_pruner: bool,
    pub repeat_tool_reminder: bool,
    pub cas_overlap_guard: bool,
    pub stream_watchdog: bool,
    pub prompt_cache_guard: bool,
}

impl OmhFlags {
    pub(crate) fn from_json(flags: &V) -> Self {
        Self {
            windows_acl_sandbox: flags["windowsAclSandbox"] == true,
            spill_pruner: flags["spillPruner"] == true,
            repeat_tool_reminder: flags["repeatToolReminder"] == true,
            cas_overlap_guard: flags["casOverlapGuard"] == true,
            stream_watchdog: flags["streamWatchdog"] == true,
            prompt_cache_guard: flags["promptCacheGuard"] == true,
        }
    }

    pub(crate) fn to_json(self) -> V {
        json!({
            "windowsAclSandbox": self.windows_acl_sandbox,
            "spillPruner": self.spill_pruner,
            "repeatToolReminder": self.repeat_tool_reminder,
            "casOverlapGuard": self.cas_overlap_guard,
            "streamWatchdog": self.stream_watchdog,
            "promptCacheGuard": self.prompt_cache_guard,
        })
    }
}

pub(crate) fn command_isolation() -> Result<bool> {
    command_flag(&object(&File::open(FLAGS)?)?)
}

fn command_flag(flags:&V)->Result<bool>{
    match flags.get("windowsAclSandbox"){
        None=>Ok(false),
        Some(value)=>value.as_bool().ok_or(IO),
    }
}

pub(crate) fn omh_flags() -> OmhFlags {
    File::open(FLAGS)
        .and_then(|file| object(&file))
        .map(|flags| OmhFlags::from_json(&flags))
        .unwrap_or_default()
}

fn object(file: &File) -> Result<V> {
    let value = file.read()?.unwrap_or(json!({}));
    if !value.is_object() { return Err(IO) }
    Ok(value)
}

pub fn limit_rounds()->Result<bool>{ Ok(object(&File::open(FLAGS)?)?["limitRounds"]==true) }

pub fn performance() -> Result<V> { object(&File::open(PERF)?) }

pub fn view() -> Result<V> {
    let flags = object(&File::open(FLAGS)?)?;
    let omh = OmhFlags::from_json(&flags);
    Ok(json!({"servers":registry::public()?,"perf":performance()?,"compatibility":true,
        "toolPolicy":{"readOnly":true,"fullFolderAccess":false,"maxWorkspaceDirs":8},
        "settings":{"limitRounds":flags["limitRounds"]==true,
            "autoApproveCommands":flags["autoApproveCommands"]==true,
            "autoApproveDeletes":flags["autoApproveDeletes"]==true,
            "windowsAclSandbox":command_flag(&flags).ok(),
            "spillPruner":omh.spill_pruner,
            "repeatToolReminder":omh.repeat_tool_reminder,
            "casOverlapGuard":omh.cas_overlap_guard,
            "streamWatchdog":omh.stream_watchdog,
            "promptCacheGuard":omh.prompt_cache_guard}}))
}

pub async fn change(input: V) -> Result<V> {
    let row = if input["action"] == "add" { Some(network::register(&input).await?) } else { None };
    tokio::task::spawn_blocking(move || {
        let _lock = WRITE.lock().map_err(|_| IO)?;
        let id = text(&input["id"]);
        match text(&input["action"]) {
            "add" => registry::add(row.ok_or(IO)?)?,
            "remove" => registry::remove(id)?,
            "perf" => return perf::update(id,&input),
            action => {
                let key = match action {
                    "round-limit" => "limitRounds",
                    "command-auto-approve" => "autoApproveCommands",
                    "delete-auto-approve" => "autoApproveDeletes",
                    "windows-acl-sandbox" => "windowsAclSandbox",
                    "spill-pruner" => "spillPruner",
                    "repeat-tool-reminder" => "repeatToolReminder",
                    "cas-overlap-guard" => "casOverlapGuard",
                    "stream-watchdog" => "streamWatchdog",
                    "prompt-cache-guard" => "promptCacheGuard",
                    _ => return Err(bad("지원하지 않는 요청입니다.")),
                };
                let enabled = input["enabled"].as_bool().ok_or(bad("설정 값은 켜짐 또는 꺼짐이어야 합니다."))?;
                let file = File::open(FLAGS)?;
                let mut flags = object(&file)?;
                flags[key] = json!(enabled);
                file.save(&flags)?;
            }
        }
        view()
    }).await.map_err(|_| IO)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn isolation_setting_must_be_boolean(){
        assert_eq!(command_flag(&json!({})), Ok(false));
        for value in [V::Null,json!(0),json!("true")]{
            assert!(command_flag(&json!({"windowsAclSandbox":value})).is_err());
        }
        for value in [true,false]{
            assert_eq!(command_flag(&json!({"windowsAclSandbox":value})), Ok(value));
        }
    }

    #[test]
    fn omh_flags_default_all_off_and_round_trip() {
        let def = OmhFlags::default();
        assert!(!def.windows_acl_sandbox);
        assert!(!def.spill_pruner);
        assert!(!def.repeat_tool_reminder);
        assert!(!def.cas_overlap_guard);
        assert!(!def.stream_watchdog);
        assert!(!def.prompt_cache_guard);
        assert_eq!(OmhFlags::from_json(&json!({})), def);
        assert_eq!(OmhFlags::from_json(&json!({"spillPruner": "true"})), def);

        let custom = json!({
            "windowsAclSandbox": true,
            "spillPruner": true,
            "repeatToolReminder": false,
            "casOverlapGuard": true,
            "streamWatchdog": true,
            "promptCacheGuard": false,
        });
        let parsed = OmhFlags::from_json(&custom);
        assert_eq!(parsed.to_json(), custom);
    }
}
