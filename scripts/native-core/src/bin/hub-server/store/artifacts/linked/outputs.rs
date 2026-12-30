use super::*;
static WRITTEN:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
    r"^(?:wrote|edited) (.+?) \(\d+ (?:chars|replacements?)\)$").unwrap());

pub(super) fn files(msg:&V)->impl Iterator<Item=&str>{
    let edits=rows(&msg["workResult"]["files"]).iter().filter_map(|r|r["path"].as_str());
    let saved=rows(&msg["fileResults"]).iter().filter(|r|r["ok"]==true).filter_map(|r|{
        WRITTEN.captures(text(&r["text"]))?.get(1).map(|m|m.as_str())
    });
    edits.chain(saved)
}
pub(in crate::store::artifacts) fn main_item(info:&V,linked:bool)->bool{
    match text(&info["ext"]){
        "py"|"rs"|"js"|"cjs"|"mjs"|"ts"|"tsx"|"jsx"|"css"|"sql"|"java"|"go"|"c"|"cpp"|"h"|"toml"|
        "ps1"|"sh"|"scss"|"bat"|"cmd"|"hpp"|"cs"|"csproj"|"sln"|"ini"|"vue"|"svelte"|"yaml"|"yml"=>false,
        _ if linked=>true,
        "md"=>!matches!(&*text(&info["name"]).to_ascii_lowercase(),"claude.md"|"journal.md"|"inbox.md"|
            "decisions.md"|"failed.md"|"questions.md"|"memory.md"|"readme.md"|"agents.md"|"environment.md"),
        _=>text(&info["kind"])!="text"
    }
}
