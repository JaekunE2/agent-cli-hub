use super::*;
use crate::sessions::{self,disk::File};
mod http;
mod room;
mod members;
mod messages;
mod threads;
mod claims;
mod board;
mod notices;
mod events;
mod reviews;
mod snapshot;
mod diagram;
mod meeting;
mod wake;
pub(in crate::projects) use wake::{refresh,pending};
pub(in crate::projects) use meeting::discuss;
pub(super) use http::routes;
pub(crate) use http::handle;
struct Room<'a>{
    p:&'a V,b:&'a mut V,people:Vec<V>,terms:&'a [V],remote:bool,at:u64,
}
fn now()->u64{crate::usage::millis() as u64}
fn uid()->Result<String>{crate::schedule_write::new_uuid().map_err(|_|storage())}
fn error(status:StatusCode,code:&str,why:&str)->Reply{
    (status,Json(json!({"ok":false,"code":code,"error":why})))
}
fn invalid()->Reply{error(StatusCode::BAD_REQUEST,"INVALID_INPUT","협업 요청 항목을 확인하세요.")}
fn missing()->Reply{error(StatusCode::NOT_FOUND,"NOT_FOUND","프로젝트 또는 협업 항목을 찾을 수 없습니다.")}
fn busy()->Reply{error(StatusCode::CONFLICT,"STATE_CHANGED","협업 정보가 변경되었습니다. 다시 확인하세요.")}
fn storage()->Reply{error(StatusCode::SERVICE_UNAVAILABLE,"COLLAB_STORAGE","협업 기록을 안전하게 읽거나 저장할 수 없습니다.")}
fn forbidden()->Reply{error(StatusCode::FORBIDDEN,"NOT_PROJECT_MEMBER","이 프로젝트에 연결된 세션과 권한을 확인하세요.")}
fn clip(v:&V,n:usize)->String{text(v).trim().chars().take(n).collect()}
fn valid(s:&str)->bool{
    !s.is_empty()&&s.encode_utf16().count()<=120&&!s.chars().any(char::is_control)&&
        !s.contains(['\\','/'])&&!matches!(s,"."|".."|"toString"|"constructor"|"prototype"|"__proto__"|"valueOf"|"hasOwnProperty")
}
fn list(v:&mut V)->Result<&mut Vec<V>>{v.as_array_mut().ok_or_else(storage)}
fn find<'a>(v:&'a mut V,id:&str)->Result<&'a mut V>{
    list(v)?.iter_mut().find(|r|r["id"]==id).ok_or_else(missing)
}
impl Room<'_>{
    fn task(&self,id:&str)->Result<&V>{
        rows(&self.p["tasks"]).iter().find(|t|t["id"]==id).ok_or_else(missing)
    }
}
