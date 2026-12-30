use super::*;
use axum::Json;
type Reply=(StatusCode,Json<V>);
pub(crate) async fn dispatch(h:Hub,b:V,terms:Vec<V>)->Reply{
    let result=tokio::spawn(run(h,b,terms)).await.unwrap_or(Err(IO));
    match result{
        Ok(v)=>(StatusCode::OK,Json(v)),
        Err(status)=>{
            let err=match status{
                MISSING=>"미리보기 대상 또는 실행을 찾을 수 없습니다.",
                CONFLICT=>"실행 창이나 작업 폴더가 변경되었습니다. 다시 여세요.",
                IO=>"브라우저와 로컬 파일 권한을 확인하세요.",
                StatusCode::NOT_IMPLEMENTED=>"현재 사용할 수 없는 검증 방식입니다.",
                StatusCode::TOO_MANY_REQUESTS=>"다른 미리보기가 끝난 후 다시 시도하세요.",
                _=>"작업 폴더와 시작 파일, 요청 항목을 확인하세요."
            };
            (status,Json(json!({"error":err})))
        }
    }
}
async fn run(h:Hub,b:V,terms:Vec<V>)->Result<V>{
    let op=text(&b["op"]).to_owned();
    match op.as_str(){
        "setup"|"report"|"history"|"remove-report"|"test-files"|"isolate"=>return tokio::task::spawn_blocking(move||{
            if b["op"]=="test-files"{
                return crate::projects::test_files(&scope::resolve(&b,&terms)?.dir,b.get("path")).ok_or(BAD)
            }
            if b["op"]=="isolate"{
                return scope::isolate(&scope::resolve(&b,&terms)?.dir)
            }
            if b["op"]=="remove-report"{return reports::remove(&scope::resolve(&b,&terms)?.keys,text(&b["id"]))}
            get(&b,&terms)
        }).await.map_err(|_|IO)?,
        "observe"=>return sessions_live::observe(&scope::checked(&b,&terms).await?.keys,&b).await,
        "open"|"scenario"|"replay"=>{},
        _=>return sessions_live::control(h,&b,&terms).await
    }
    let scope=scope::checked(&b,&terms).await?;
    let mut b=b;
    if b["dynamic"]==true{
        if !b["candidate"].is_null(){return Err(BAD)}
        if b["install"]==true{
            let dir=scope.dir.clone();
            tokio::task::spawn_blocking(move||node_app::install(&dir)).await.map_err(|_|IO)??;
        }
        if text(&b["entry"]).is_empty(){
            let dir=scope.dir.clone();
            let plan=tokio::task::spawn_blocking(move||site::plan::load(&dir)).await.map_err(|_|IO)??;
            if plan["dynamic"]!=true{return Err(BAD)}
            b["entry"]=plan["entry"].clone();
        }
    }
    let slot=sessions_live::reserve()?;
    if op=="open"{return sessions_live::open(scope,b,slot).await}
    let mut recipe=if op=="replay"{reports::replay(&scope.keys,text(&b["id"]))?}
        else{
            if b["term"].is_null()||["project","sid","candidate","appId"].iter().any(|k|!b[k].is_null()){return Err(BAD)}
            player::recipe(&b)?
        };
    if b["dynamic"]==true{
        recipe["dynamic"]=json!(true);
        if text(&recipe["entry"]).is_empty(){recipe["entry"]=b["entry"].clone();}
    }
    sessions_live::scenario(scope,&b,recipe,slot).await
}
