use super::*;
use super::browser::{Browser,View};
use tokio::time::{sleep,Duration,timeout};
mod request;
mod actions;
use request::Job;
type Step<T>=std::result::Result<T,&'static str>;

pub(super) async fn run(a:&Args)->Step<V>{
    let job=request::parse(a)?;
    let site=root().map_err(|_|"도구 설치 경로를 확인하세요.")?.join("jelly/out");
    let origin=jelly::start(site,None).map_err(|_|"로컬 편집기를 열 수 없습니다.")?;
    let mut browser=Browser::open(&origin).await?;
    let r=timeout(Duration::from_secs(180),perform(&job,&mut browser)).await;
    browser.close().await;
    r.map_err(|_|"편집 시간이 초과되었습니다.")?
}
async fn perform(job:&Job,b:&mut Browser)->Step<V>{
    b.visit(&format!("/{}/",job.id)).await?;
    let mut view=b.ready().await?;
    let inputs=view.info()["inputs"].take();
    if !job.paths.is_empty(){
        let input=view.files.get(job.input).ok_or("파일 입력 번호를 확인하세요.")?;
        if job.paths.len()>1&&input.details["multiple"]!=true{return Err("이 입력은 파일 하나만 지원합니다.")}
        b.upload(input.node,&job.paths).await?;
        sleep(Duration::from_millis(300)).await;
        view=b.ready().await?;
    }
    let mut saved=None;
    for action in &job.actions{
        if let Some(bytes)=actions::apply(b,&view,action,job.out.as_deref()).await?{
            let dst=job.out.as_ref().ok_or("출력 파일이 필요합니다.")?;
            output(dst,&bytes).map_err(|_|"기존 파일은 덮어쓰지 않습니다. 새 경로를 확인하세요.")?;
            saved=Some(json!({"path":dst,"bytes":bytes.len()}));
        }else{
            sleep(Duration::from_millis(95)).await;
            view=b.view().await?;
        }
    }
    if !job.actions.is_empty()&&saved.is_none(){
        for _ in 0..4{
            sleep(Duration::from_millis(550)).await;
            let next=b.view().await?;
            if next.info()==view.info(){break}
            view=next
        }
    }
    let mut result=view.info();
    result["inputs"]=inputs;
    result["id"]=json!(job.id);
    if let Some(s)=saved{result["saved"]=s}
    Ok(result)
}
