use axum::{Router,middleware,routing::{get,post}};
use std::{env,io,sync::{Arc,atomic::AtomicBool}};
#[path="../../usage/mod.rs"] mod usage;
#[path="../../instance.rs"] mod instance;
#[path="../../research_location/mod.rs"] mod research_location;
mod dashboard;
mod smart_health;
mod device;
mod auth;
mod user_data;
mod activity;
mod diagnostics;
mod relay;
#[path="../browser/mod.rs"]
pub mod browser;
mod remote;
mod plugins;
mod history;
mod sessions;
mod projects;
use projects::details::verification::external as checks;
mod library;
mod store;
mod redaction;
mod web;
mod workspace;
mod settings;
mod seen;
mod attention;
#[path="../../schedule/mod.rs"] mod schedule;
mod schedule_preview;
#[path="../../scheduler/archive/reader.rs"] mod archive;
mod schedule_read;
mod schedule_write;
#[path="../../scheduler/native_events.rs"] mod native_events;
#[path="../../schedule_term.rs"] mod schedule_term;
mod schedule_socket;
#[path="../../alerts/mod.rs"] mod alerts;
mod events;
#[path="../../receipts/mod.rs"] mod receipts;
#[path="../../prefs.rs"] mod prefs;
#[path="../../layout.rs"] mod layout;
mod host;
mod reconnect;
#[path="../../remote_rows.rs"] mod remote_rows;
mod desktop;
mod term;
mod viewer;
mod push;
mod upload;
mod local_time;
mod stream;
mod chat;
mod git_review;
mod lifecycle;
mod project_memory;
mod local_llm;
mod snippets;
mod mini;
mod code;
mod structured;
mod backup;
mod launch;
mod read;
#[allow(dead_code)]
#[path="../../../../../desktop/src/service/verify.rs"] mod verify;

#[derive(Clone)]
struct Hub{
    boot_ms:i64,
    port:u16,
    bus:events::Bus,
    dashboard:Arc<dashboard::Service>,
    host:Arc<host::Pty>,
    relay:Arc<relay::Control>,
    auth:Arc<auth::Keys>,
    stopping:Arc<AtomicBool>,
    stop:tokio::sync::watch::Sender<bool>,
}

fn hex(bytes:&[u8])->String{bytes.iter().map(|b|format!("{b:02x}")).collect()}
fn port(name:&str,default:u16)->io::Result<u16>{
    env::var(name).map_or(Ok(default),|s|s.parse().map_err(|_|io::ErrorKind::InvalidInput.into()))
}
#[path="../../data_lock.rs"] mod data_lock;
#[tokio::main(worker_threads=2)]
async fn main()->Result<(),Box<dyn std::error::Error+Send+Sync>>{
    if env::args_os().nth(1).as_deref()==Some(std::ffi::OsStr::new("--report-tool")){return Ok(sessions::hooks::report().await?)}
    let _lock=data_lock::acquire(std::path::Path::new("."))?;
    if std::path::Path::new(".import-pending").try_exists()?{
        return Err("Data import incomplete".into())
    }
    let requested=port("CCD_PORT",7777)?;
    let listener=tokio::net::TcpListener::bind(("127.0.0.1",requested)).await?;
    let auth=Arc::new(auth::Keys::load()?);
    let dashboard=dashboard::Service::new(requested)?;
    let host=Arc::new(host::Pty::connect(port("CCD_PTY_PORT",7779)?,&auth.token).await?);
    let (stop,mut shutdown)=tokio::sync::watch::channel(false);
    let hub=Hub{boot_ms:usage::millis(),relay:Arc::default(),bus:tokio::sync::broadcast::channel(64).0,port:listener.local_addr()?.port(),host,auth,stop,dashboard,
        stopping:Arc::new(AtomicBool::new(false))};
    let diagnostics=diagnostics::start(&hub);
    if instance::enabled(hub.port,"CCD_RECOVER"){lifecycle::recover(&hub).await;}
    let autopilot=instance::enabled(hub.port,"CCD_AUTOPILOT");
    if autopilot{projects::plan::recover(&hub).await;}
    push::start(&hub);
    dashboard::watch(hub.clone());
    dashboard::home::webhooks::start(hub.clone());
    if autopilot{library::jobs::wake(hub.clone());}
    relay::board::activity::start(hub.clone());
    events::watch(hub.clone());
    relay::start(hub.clone());

    remote::observe(hub.clone());
    plugins::start(&hub);
    #[cfg(windows)]sessions::hooks::start(hub.clone());
    if autopilot{
        projects::plan::observe(hub.clone());
        projects::plan::start_forge(hub.clone());
        sessions::chains::start(hub.clone());
    }
    if instance::enabled(hub.port,"CCD_SCHEDULES"){
        schedule_write::recover(hub.clone());
        schedule_write::start(hub.clone());
        schedule_write::watch(hub.clone());
    }
    store::updates::start(requested,hub.stop.subscribe());
    dashboard::home::integrity::init_startup_hash();
    let app=Router::new()
        .merge(lifecycle::routes())
        .merge(remote::routes())
        .merge(plugins::routes())
        .merge(sessions::chains::routes())
        .merge(sessions::hooks::routes())
        .merge(project_memory::routes())
        .merge(local_llm::routes())
        .merge(snippets::routes())
        .route("/api/mini-note",axum::routing::post(mini::sync))
        .merge(code::routes())
        .merge(workspace::routes())
        .merge(structured::routes())
        .merge(backup::routes())
        .route("/api/plugins/mobile-web/push",get(push::get).post(push::post)
            .layer(axum::extract::DefaultBodyLimit::max(8192)))
        .route("/share",get(web::serve).post(web::serve))
        .route("/api/system/update",get(dashboard::home::get))
        .route("/api/system/update/policy",post(dashboard::home::post))
        .route("/api/system/update/dismiss-note",post(dashboard::home::get))
        .route("/api/system/verify-integrity",get(dashboard::home::integrity::handler))
        .route("/api/diagnostics/report",post(diagnostics::report::handler)
            .layer(axum::extract::DefaultBodyLimit::max(16 * 1024 * 1024)))
        .route("/api/upload",post(upload::local))
        .route("/api/wiki-media",get(upload::wiki::read).post(upload::wiki::save)
            .layer(axum::extract::DefaultBodyLimit::max(16*1024*1024)))
        .route("/api/git/target",get(git_review::get).post(git_review::set))
        .route("/api/git/workspace",get(git_review::get))
        .route("/api/git/review",get(git_review::get))
        .route("/api/git/last-turn",get(git_review::get))
        .route("/api/git/history",get(git_review::get))
        .route("/api/git/commit-files",get(git_review::get))
        .route("/api/git/worktree/remove",post(git_review::set))
        .route("/api/git/worktree/prune-safe",post(git_review::set))
        .route("/api/git/session",post(git_review::set))
        .route("/api/git/checkpoint",post(git_review::set))
        .route("/api/git/checkpoint/restore",post(git_review::set))
        .route("/api/git/revert-file",post(git_review::set))
        .route("/api/git/range",post(git_review::set))
        .route("/api/git/stage",post(git_review::set))
        .route("/api/git/unstage",post(git_review::set))
        .route("/api/git/commit-message",post(git_review::set))
        .route("/api/git/commit",post(git_review::set))
        .route("/api/git/push",post(git_review::set))
        .route("/api/git/diff",get(git_review::get))
        .route("/api/session/edit-overlaps",get(git_review::get))
        .route("/api/session/impact",get(git_review::get))
        .route("/api/session/git-summary",get(git_review::get))
        .route("/api/chat-progress",get(history::smart::get).post(history::smart::set))
        .route("/api/converter-kit",get(dashboard::home::get).post(dashboard::home::converter::local)
            .layer(axum::extract::DefaultBodyLimit::max(128*1024*1024)))
        .route("/api/test-device",get(device::get).post(device::post).layer(axum::extract::DefaultBodyLimit::max(1024)))
        .route("/api/hud-control",post(device::control).layer(axum::extract::DefaultBodyLimit::max(52*1024)))
        .route("/api/gpu",get(dashboard::home::get))
        .route("/api/research",get(dashboard::home::get))
        .route("/api/calendar",get(dashboard::home::get))
        .route("/api/codex/tokens",get(dashboard::home::get))
        .route("/api/codex/reset-credits",get(dashboard::home::get).post(dashboard::home::post))
        .route("/api/agy/quota",get(dashboard::home::get))
        .route("/api/agy/swap",post(dashboard::home::post))
        .route("/api/agy/usage",post(dashboard::home::post))
        .route("/api/agy/benefits/config",post(dashboard::home::post))
        .route("/api/agy/benefits",get(dashboard::home::get))
        .route("/api/dots/status",get(dashboard::home::get))
        .route("/api/delegation/approve",post(dashboard::home::delegation::post))
        .route("/api/delegation/after",post(dashboard::home::delegation::post))
        .route("/api/delegation/pipeline/cancel",post(dashboard::home::delegation::post))
        .route("/api/delegation/state",get(dashboard::home::get))
        .route("/api/calendar/event",post(dashboard::home::post))
        .route("/api/calendar/event/delete",post(dashboard::home::post))
        .route("/api/calendar/task",post(dashboard::home::post))
        .route("/api/calendar/task/add",post(dashboard::home::post))
        .route("/api/preview",post(dashboard::home::preview_request).layer(axum::extract::DefaultBodyLimit::max(128000)))
        .route("/api/delegation/config",get(dashboard::home::get).post(dashboard::home::post))
        .route("/api/recent",get(history::recent))
        .route("/api/recent/hide",post(sessions::erase::post))
        .route("/api/term/cpu",get(sessions::metrics::cpu))
        .merge(sessions::checks::routes())
        .route("/api/session/traces",get(sessions::get))
        .route("/api/session/reference",get(sessions::get).post(sessions::post))
        .route("/api/session-groups",get(sessions::get).post(sessions::post))
        .route("/api/session-groups/metrics",get(sessions::metrics::local))
        .route("/api/session-groups/orphan-driver",axum::routing::post(sessions::metrics::remove_driver))
        .route("/api/session-groups/note",get(sessions::get).post(sessions::post))
        .route("/api/session-groups/wiki",get(sessions::get).post(sessions::post))
        .route("/api/project-wiki",get(sessions::get).post(sessions::post)
            .layer(axum::extract::DefaultBodyLimit::max(32*1024*1024)))
        .route("/api/favorites",post(sessions::post))
        .route("/api/transcript/fork",post(history::branches::post))
        .route("/api/transcript/edit",post(history::branches::post))
        .route("/api/transcript/title",post(sessions::post))
        .route("/api/session/archive",get(sessions::archive::api::get).post(sessions::archive::api::post))
        .route("/api/session/backup",get(sessions::backup::get).post(sessions::backup::post))
        .merge(projects::plan::routes())
        .route("/api/fs/dirs",get(projects::folders::list))
        .route("/api/fs/mkdir",post(projects::folders::create))
        .route("/api/fs/pick-dir",post(projects::folders::pick))
        .route("/api/fs/open-dir",post(projects::folders::open_dir))
        .route("/api/projects",get(projects::list).post(projects::write).delete(projects::plan::remove))
        .route("/api/projects/lifecycle",post(projects::write))
        .route("/api/projects/leader",get(projects::details::local).post(projects::plan::leader).put(projects::plan::leader))
        .route("/api/projects/version-summary",get(projects::details::local))
        .route("/api/projects/version-results",get(projects::details::local))
        .route("/api/projects/file-snapshots",get(projects::details::local))
        .route("/api/projects/task-chat-status",get(projects::details::local))
        .route("/api/projects/task-chat",get(projects::details::local).post(projects::details::chats::local)
            .patch(projects::details::chats::local).delete(projects::details::chats::local))
        .route("/api/projects/task-reply",get(projects::details::local).post(projects::details::reply::local))
        .route("/api/projects/task-result",get(projects::details::local))
        .route("/api/projects/behavior-verification",get(projects::details::local).post(projects::details::verification::run))
        .route("/api/projects/start",post(projects::start))
        .route("/api/projects/resources",post(projects::write))
        .route("/api/account-prefs",get(projects::options::get).post(projects::options::set))
        .route("/api/projects/cli-options",get(projects::options::catalog))
        .route("/api/projects/accounts",get(store::accounts::list))
        .route("/api/shared-library",post(library::handle).layer(axum::extract::DefaultBodyLimit::max(13*1024*1024)))
        .route("/api/artifact-reviews",get(store::artifacts::reviews::get).post(store::artifacts::reviews::post))
        .route("/api/artifacts",get(store::artifacts::list))
        .route("/api/artifacts/add",post(store::artifacts::add))
        .route("/api/artifacts/converted",post(store::artifacts::converted).layer(axum::extract::DefaultBodyLimit::max(20*1024*1024)))
        .route("/api/artifacts/check",post(store::artifacts::check))
        .route("/api/artifacts/hide",post(store::artifacts::hide))
        .route("/api/artifacts/open-native",post(store::artifacts::open_native))
        .route("/api/artifact-file",get(store::artifacts::download))
        .route("/api/apps/{id}/behavior-verification",get(checks::app).post(checks::run_app).layer(axum::extract::DefaultBodyLimit::max(4096)))
        .route("/api/transcript/verification",post(projects::details::verification::artifact::submit).layer(axum::extract::DefaultBodyLimit::max(300000)))
        .route("/api/transcript/behavior-verification",get(checks::session).post(checks::run_session).layer(axum::extract::DefaultBodyLimit::max(4096)))
        .route("/api/apps",get(store::apps::list).post(store::manage::create))
        .route("/api/apps/{id}",get(store::apps::one).post(store::manage::import).put(store::manage::edit).delete(store::package::remove))
        .route("/api/apps/{id}/runtime",get(store::runtime::status))
        .route("/api/apps/{id}/run",post(store::action::run))
        .route("/api/apps/{id}/cancel",post(store::action::cancel))
        .route("/api/apps/{id}/session/open",post(store::link::open))
        .route("/api/apps/{id}/send-to-chat",post(store::link::send))
        .route("/api/apps/{id}/runs",get(store::runs::list))
        .route("/api/apps/{id}/runs/{run}",get(store::runs::detail).delete(store::runs::remove))
        .route("/api/apps/{id}/files",get(store::outputs::files))
        .route("/api/apps/{id}/export-info",get(store::export::info))
        .route("/api/apps/{id}/export",post(store::export::start).get(store::export::direct))
        .route("/api/apps/{id}/export-status",get(store::export::status))
        .route("/api/apps/{id}/export-download",get(store::export::download))
        .route("/api/apps/{id}/data",get(store::outputs::data).delete(store::outputs::remove))
        .route("/api/apps/{id}/view",get(store::outputs::view))
        .route("/api/apps/{id}/view/{*file}",get(store::outputs::view_file))
        .route("/api/apps-store/package",post(store::package::handle))
        .route("/api/apps-store",get(store::catalog))
        .route("/api/adapters",get(launch::adapters::list))
        .route("/api/adapters/reload",post(launch::adapters::reload))
        .route("/api/apps-store/adapters",get(store::adapters))
        .route("/api/apps-store/source",post(store::change).delete(store::change))
        .route("/api/apps-store/asset",get(store::asset))
        .route("/api/apps-store/inspect",post(store::inspect))
        .route("/api/apps-store/updates",get(store::updates::list))
        .route("/api/apps-store/updates/policy",post(store::updates::policy))
        .route("/api/apps-store/updates/check",post(store::updates::check))
        .route("/api/chbook/config",get(relay::board::get).post(relay::board::set))
        .route("/api/chbook/activity",get(relay::board::activity::get).post(relay::board::activity::post))
        .route("/api/chbook/ping",post(relay::board::ping))
        .route("/api/chbook/preview",post(relay::board::preview))
        .route("/api/chbook/reissue",post(relay::board::reissue))
        .route("/api/transcript",get(history::transcript))
        .route("/api/transcript/work-diff",get(history::work::local))
        .route("/api/transcript/questions",get(history::extras::get))
        .route("/api/session/subagents",get(history::extras::get))
        .route("/api/session/subagent-detail",get(history::extras::get))
        .route("/api/hooks/events",get(history::extras::get))
        .route("/api/switch/candidates",get(projects::options::candidates::get))
        .route("/api/gemini-chat",get(history::gemini::api::get).post(history::gemini::api::post))
        .route("/api/relay/status",get(relay::status))
        .route("/api/relay/toggle",post(relay::toggle))
        .route("/api/relay/pair-code",post(relay::pair))
        .route("/api/relay/devices",axum::routing::delete(relay::revoke))
        .route("/api/relay/diagnostics",get(relay::diagnostics))
        .route("/api/attention/seen",post(attention::mark))
        .route("/api/work-summary",get(schedule_read::summary::get))
        .merge(schedule_read::router())
        .merge(dashboard::home::webhooks::router())
        .merge(dashboard::home::triggers::routes())
        .merge(dashboard::home::share::router())
        .merge(dashboard::home::gdrive::router())
        .merge(dashboard::home::gflow::router())
        .merge(dashboard::home::calendar::extra_routes())
        .merge(dashboard::home::agy_benefits_router())
        .merge(dashboard::home::research_router())
        .merge(dashboard::home::update::router())
        .merge(dashboard::system_extra::router())
        .merge(dashboard::system_ops::router())
        .route("/api/events",get(events::open))
        .route("/api/term/seen",post(seen::write))
        .route("/api/term/unread",post(seen::write))
        .route("/api/term/read",get(read::screen))
        .route("/api/term/new",post(launch::start))
        .route("/api/term/launch",post(launch::lookup))
        .route("/api/term/send",post(chat::send))
        .route("/api/term/delivery",post(chat::receipt))
        .route("/api/console/read",get(chat::console::read))
        .route("/api/console/send",post(chat::console::send))
        .route("/api/console/delivery",post(chat::console_receipt))
        .route("/api/term/chat-queue",get(chat::list).post(chat::change))
        .route("/api/term/stream",get(stream::read).post(stream::write))
        .route("/ws/schedules",get(schedule_socket::open))
        .route("/ws/term",get(viewer::open))
        .route("/api/ui-prefs",get(settings::read).post(settings::write))
        .route("/api/usage",get(dashboard::usage))
        .route("/api/usage/accounts",get(dashboard::accounts).post(dashboard::accounts))
        .route("/api/services/usage/start",post(dashboard::start))
        .route("/api/smart/health",get(smart_health::get))
        .route("/api/overview",get(desktop::overview))
        .route("/api/desktop/identity",get(desktop::identity))
        .route("/api/restart-guard",get(desktop::guard))
        .route("/api/desktop/shutdown",post(desktop::shutdown))
        .route("/api/auth/launch",post(auth::issue))
        .route("/api/auth/cookie",get(auth::cookie))
        .fallback(get(web::serve))
        .layer(middleware::from_fn_with_state(hub.clone(),auth::check))
        .merge(dashboard::home::triggers::webhook_route())
        .merge(dashboard::home::gdrive::callback_route())
        .merge(dashboard::home::calendar::callback_route())
        .merge(dashboard::local_proxy::router())
        .layer(middleware::from_fn(web::locale::translate_api))
        .with_state(hub);
    if requested==0{println!("{}",listener.local_addr()?.port());}
    axum::serve(listener,app).with_graceful_shutdown(async move{
        let _=shutdown.changed().await;
    }).await?;
    dashboard::home::close_previews().await;
    dashboard::home::share::shutdown();
    store::export::clear();
    let _=diagnostics.await;
    Ok(())
}
