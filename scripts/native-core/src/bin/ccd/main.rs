use serde_json::{Value as V,json};
use std::{env,path::PathBuf,time::Duration};
use args::Args;
use client::Client;
type Result<T>=std::result::Result<T,String>;
mod args;
mod client;
mod codex;
mod hud;
#[cfg(debug_assertions)]
mod ui_dev;
mod system;
mod hub_ops;
mod lifecycle_ops;
mod ask;
mod launch;
mod collab;
mod preview;
mod terminal;
mod history;
mod remote;
mod plugins;
#[path="../browser/mod.rs"]
pub mod browser;
mod convert;
mod llm;
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
fn list(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn encode(s:&str)->String{percent_encoding::utf8_percent_encode(s,percent_encoding::NON_ALPHANUMERIC).to_string()}
fn output(a:&Args,r:&V,s:&str){if a.has("json"){println!("{r}")}else{println!("{s}")}}
fn print(r:&V){println!("{r}")}
fn unique()->Result<String>{
    let mut bytes=[0u8;16];
    getrandom::fill(&mut bytes).map_err(|_|"요청 ID를 만들지 못했습니다.")?;
    Ok(crate::hex(&bytes))
}
fn hex(bytes:&[u8])->String{bytes.iter().map(|b|format!("{b:02x}")).collect()}
#[tokio::main(flavor="current_thread")]
async fn main(){
    if let Err(e)=run().await{eprintln!("{e}");std::process::exit(1)}
}
async fn run()->Result<()>{
    let a=Args::parse(env::args().skip(1))?;
    let cmd=a.pos(0);
    if matches!(cmd,""|"help"|"-h")||a.has("help"){
        println!("ccd ls | read | send | keys | wait <t:ID> [-n N] [--json]\nccd hud-brief\nccd codex [ls|add|rm|tokens]\nccd search 검색어 | log <ID> [--at N]\nccd new codex [--parent t:ID --same-model] [--fast|--no-fast] [--cwd DIR]\nccd ask <claude|codex|agy|gflow> 질문 [--session ID] [--json]\nccd collab <status|join|inbox|ask|wait|reply|graph> --project ID\nccd nas where|ls|push <DIR>\nccd delta where|ls|stage|fetch <DIR> --node NODE\nccd gpu ls|plan|request|wait|run|est|on|off|release|priority|fetch\nccd requests|drive|calls|telegram|gpt|pickle|dot\nccd llm 질문|models|agent|tools|rules [--url 주소] [--model 모델]\nccd convert list|catalog|jelly|targets|filee|TOOL\nccd preview [history|replay ID] --session t:ID [--file FILE]");
        return Ok(())
    }
    if cmd=="convert"{return convert::run(&a).await}
    if cmd=="llm"{return llm::run(&a).await}
    if cmd=="gpt"{return plugins::gpt::run(&a)}
    if cmd=="up"{return lifecycle_ops::up(&a).await}
    let c=Client::open()?;
    match cmd{
        "ls"|"read"|"send"|"keys"|"wait"=>terminal::run(&c,&a).await,
        #[cfg(debug_assertions)]
        "ui-dev"=>ui_dev::run(&c).await,
        "hud-brief"=>hud::run(&c).await,
        "codex"=>codex::run(&c,&a).await,
        "log"|"search"=>history::run(&c,&a).await,
        "new"=>launch::run(&c,&a).await,
        "ask"=>ask::run(&c,&a).await,
        "collab"=>collab::run(&c,&a).await,
        "requests"|"req"|"drive"|"calls"|"telegram"=>plugins::run(&c,&a).await,
        "pickle"=>remote::pickle(&c,&a).await,
        "dot"=>remote::dot(&c,&a).await,
        "nas"|"delta"=>remote::storage(&c,&a).await,
        "gpu"=>remote::run(&c,&a).await,
        "preview"=>preview::run(&c,&a).await,
        "notice"|"notices"|"operator"|"usage"|"accounts"|"switch"|"research"|"reload"|"url"=>system::run(&c,&a).await,
        "artifact"|"files"|"app"|"apps"|"schedule"|"schedules"|"calendar"|"chbook"=>hub_ops::run(&c,&a).await,
        "close"|"harness"|"notebook"|"nb"|"restart"=>lifecycle_ops::run(&c,&a).await,
        _=>Err("지원하지 않는 명령입니다. ccd help".into())
    }
}

