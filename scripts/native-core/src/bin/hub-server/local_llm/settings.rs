use super::*;

mod perf;
pub(crate) static WRITE: std::sync::Mutex<()> = std::sync::Mutex::new(());
const FLAGS: &str = "data/local-llm-settings.json";
const PERF: &str = "data/local-llm-perf.json";

fn object(file: &File) -> Result<V> {
    let value = file.read()?.unwrap_or(json!({}));
    if !value.is_object() { return Err(IO) }
    Ok(value)
}

pub fn limit_rounds()->Result<bool>{ Ok(object(&File::open(FLAGS)?)?["limitRounds"]==true) }

pub fn performance() -> Result<V> { object(&File::open(PERF)?) }

pub fn view() -> Result<V> {
    let flags = object(&File::open(FLAGS)?)?;
    Ok(json!({"servers":registry::public()?,"perf":performance()?,"compatibility":true,
        "toolPolicy":{"readOnly":true,"fullFolderAccess":false,"maxWorkspaceDirs":8},
        "settings":{"limitRounds":flags["limitRounds"]==true,
            "autoApproveCommands":flags["autoApproveCommands"]==true,
            "autoApproveDeletes":flags["autoApproveDeletes"]==true}}))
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
