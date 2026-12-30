use super::*;
use tokio::sync::{Semaphore,SemaphorePermit};

// Every job owns one source ID from the activity check until final publication.
static COPIES:Semaphore=Semaphore::const_new(2);
pub(super) struct Job{
    _claim:erase::Claim,
    _slot:SemaphorePermit<'static>
}
pub(super) async fn reserve(id:&str)->Result<Job>{
    if !files::valid(id){return Err(INVALID)}
    let claim=erase::claim(id).ok_or((Code::CONFLICT,"같은 세션을 다른 작업에서 사용 중입니다."))?;
    let slot=COPIES.acquire().await.map_err(|_|ERROR)?;
    Ok(Job{_claim:claim,_slot:slot})
}
#[cfg(test)]
mod tests{
    use super::*;
    #[tokio::test]
    async fn ownership(){
        let id="aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeee01";
        let one=reserve(id).await.unwrap();
        assert!(matches!(reserve(id).await,Err((Code::CONFLICT,_))));
        let two=reserve("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeee02").await.unwrap();
        assert_eq!(COPIES.available_permits(),0);
        drop((one,two));
        assert!(reserve(id).await.is_ok());
    }
}
