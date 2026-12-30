use serde_json::{json,Value as V};
use std::collections::HashSet;
type Result<T>=std::result::Result<T,&'static str>;
#[path="links.rs"] mod links;
#[path="events.rs"] mod events;
#[path="context.rs"] mod context;
#[path="feed.rs"] pub mod feed;
pub use context::resolve;
pub use links::validate;
pub use events::{files,poll};
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn yes(v:&V)->bool{!v.is_null()&&v!=false&&v!=0&&v!=""}
fn occupied(r:&V)->bool{
    matches!(text(&r["status"]),"starting"|"running")||
        (r["status"]=="interrupted"&&r["reason"]=="WORKER_UNCERTAIN")
}
