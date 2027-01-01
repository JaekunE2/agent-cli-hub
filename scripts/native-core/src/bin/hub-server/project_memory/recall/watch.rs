use super::*;
use turns::{Source,Stream};
fn fingerprint(s:&str)->String{digest(s.trim().replace("\r\n","\n").as_bytes())}

pub(super) fn start(h:Hub,src:Source,pos:u64,b:V,root:Option<PathBuf>,query:&str,at:i64,learn:bool){
    static LIMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(64);
    let Ok(permit)=LIMIT.try_acquire()else{return};
    let wanted=fingerprint(query);
    let mut stream=Stream::default();
    stream.pos=pos;
    tokio::spawn(async move{
        let _permit=permit;
        let start=std::time::Instant::now();
        let mut delay=0;
        while start.elapsed().as_secs()<86400{
            tokio::time::sleep(Duration::from_secs(delay)).await;
            if h.stopping.load(std::sync::atomic::Ordering::Relaxed){break}
            let (h,src,b,root,wanted)=(h.clone(),src.clone(),b.clone(),root.clone(),wanted.clone());
            let result=tokio::task::spawn_blocking(move||{
                let mut done=false;
                let mut batch=if delay==0{boundary::Batch::initial(&src,pos)}else{Default::default()};
                if history::files::plain(&src.path)?.len()!=stream.pos{
                    stream.read_with(&src,&h.auth.token,|pos,event|{
                        if src.agent=="codex"{batch.observe(pos,event)}
                    },|row|{
                        if done{return true}
                        let Some(mut turn)=row else{return true};
                        if turn.at<at-1000||fingerprint(&turn.request)!=wanted{return true}
                        done=true;
                        let _guard=GATE.blocking_lock();
                        let Ok(store)=Store::load(&b)else{return false};
                        if store.root!=root||!auto::enabled(&store,&src.id)||
                            !auto::visible(&src.id){return false}
                        turn.request=cut(&turns::summary(&turn.request,&h.auth.token),240);
                        let Some(body)=turn.pair()else{return false};
                        let input=json!({"action":"save","sessionId":src.id,"source":format!("Auto {}",src.agent),"text":body});
                        let saved=notes::run(&store,&input,&h.auth.token,Some(turn.at));
                        drop(_guard);
                        match saved{
                            Ok(v) if v["id"].is_string()&&
                                matches!(turns::kind(&turn.request,&turn.answer),"사용자 선호"|"결정"|"문제 해결"|"작업 결과")=>{
                                if learn{learning::completed(&store,&src,&turn,at,&h.auth.token)}
                                if let Err(err)=library::jobs::collect(&h,&store.cwd,&store.key,src.agent,&body,&turn.answer){
                                    eprintln!("프로젝트 위키 원문을 대기열에 등록하지 못했습니다: {err}");
                                }
                            }
                            Err(err)=>eprintln!("프로젝트 기억을 자동 저장하지 못했습니다: {err}"),
                            _=>{}
                        }
                        true
                    })?;
                }
                let _=boundary::refresh(&src,&b,&root,&h.auth.token,batch);
                (!done).then_some(stream)
            }).await;
            let Ok(Some(next))=result else{break};
            stream=next;
            delay=(delay+1).clamp(2,15);
        }
    });
}
