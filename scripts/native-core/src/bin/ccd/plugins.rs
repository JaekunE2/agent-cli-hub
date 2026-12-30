use super::*;
mod requests;
mod drive;
mod calls;
mod telegram;
pub(crate) mod gpt;

pub(super) async fn run(c:&Client,a:&Args)->Result<()>{
    match a.pos(0){
        "telegram"=>telegram::run(c,a).await,
        "calls"=>calls::run(c,a).await,
        "drive"=>drive::run(c,a).await,
        "req"|"requests"=>requests::run(c,a).await,
        _=>Err("지원하지 않는 플러그인 명령입니다.".into())
    }
}
