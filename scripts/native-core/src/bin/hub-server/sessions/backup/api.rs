use super::*;
use std::sync::atomic::{AtomicBool,Ordering};
use axum::response::{IntoResponse,Response};
pub(super) struct Cancel(Arc<AtomicBool>);
impl Cancel{
    pub fn stopped(&self)->bool{self.0.load(Ordering::Relaxed)}
}
impl Drop for Cancel{
    fn drop(&mut self){self.0.store(true,Ordering::Relaxed)}
}
fn serve(b:Option<V>,terms:Vec<V>,cancel:Cancel)->Result<V>{
    let Some(input)=b else{return config()};
    let b=&input;
    let busy=(Code::CONFLICT,"다른 백업 작업이 진행 중입니다.");
    if b["action"]=="save"{
        let _write=ACCESS.try_write().map_err(|_|busy)?;
        return save(b)
    }
    let _guard=ACCESS.try_read().map_err(|_|busy)?;
    match text(&b["action"]){
        "copy"=>{
            let id=text(&b["id"]);
            if !files::valid(id)||!policy::archived().ok_or(IO)?.contains(id)
                ||policy::read().ok_or(IO)?.hidden.contains(id)||archive::active(&terms,id){
                return Err((Code::BAD_REQUEST,"실행 중이 아닌 보관된 대화를 선택하세요."))
            }
            let src=catalog::current(id).ok_or(ERROR)?;
            copy(&src,Some(&cancel))?.ok_or(ERROR)
        }
        "list"=>paths::list(&target(text(&config()?["folder"]))?),
        "validate"=>{
            let Some(folder)=b["folder"].as_str() else { return Err(INVALID) };
            Ok(rescue::validate_target(folder))
        }
        "seed"=>{
            static SEED:Mutex<()>=Mutex::new(());
            let _one=SEED.try_lock().map_err(|_|busy)?;
            let name=text(&b["name"]);
            if paths::parse(name).is_none(){
                return Err((Code::BAD_REQUEST,"올바른 백업 파일 이름을 지정하세요."))
            }
            let dir=target(text(&config()?["folder"]))?;
            let path=dir.join(name);
            rescue::build_seed_payload(&path,text(&b["id"])).map_err(|msg|{
                let code=if msg=="백업 파일을 찾을 수 없습니다."{Code::NOT_FOUND}else{Code::BAD_REQUEST};
                (code,msg)
            })
        }
        "preview"=>{
            static PREVIEW:Mutex<()>=Mutex::new(());
            let _one=PREVIEW.try_lock().map_err(|_|busy)?;
            preview::read(&target(text(&config()?["folder"]))?,b,&cancel)
        }
        _=>Err(INVALID)
    }
}
async fn run(h:Hub,headers:HeaderMap,b:Option<V>)->Response{
    if !local(&headers){return routes::error(DENIED).into_response()}
    let (terms,job)=if let Some(input)=b.as_ref().filter(|v|v["action"]=="copy"){
        let job=match permit::reserve(text(&input["id"])).await{
            Ok(v)=>v,Err(e)=>return routes::error(e).into_response()
        };
        let Ok((terms,_))=h.host.display(&h.auth.token).await else{return routes::error(ERROR).into_response()};
        (terms,Some(job))
    }else{(vec![],None)};
    let signal=Cancel(Arc::default());
    let cancel=Cancel(signal.0.clone());
    let r=tokio::task::spawn_blocking(move||{let _job=job;serve(b,terms,cancel)}).await;
    let reply=match r{
        Ok(Ok(v))=>(Code::OK,Json(v)),
        Ok(Err(e))=>routes::error(e),
        _=>routes::error(ERROR)
    };
    ([("cache-control","private, no-store")],reply).into_response()
}
pub async fn get(State(h):State<Hub>,headers:HeaderMap)->Response{run(h,headers,None).await}
pub async fn post(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Response{run(h,headers,Some(b)).await}
