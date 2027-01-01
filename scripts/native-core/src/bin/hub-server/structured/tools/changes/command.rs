use super::*;
mod trusted;
mod audit;
mod inputs;
const ISOLATION:Fail=(Code::FORBIDDEN,"Windows AppContainer 격리를 준비할 수 없어 프로그램을 실행하지 않았습니다.");
mod process;
#[cfg(test)] mod tests;
pub(super) const DECLINED:Fail=(Code::FORBIDDEN,"명령을 승인하지 않아 실행하지 않았습니다.");
const FAILED:Fail=(Code::BAD_REQUEST,"허브 PC에서 실행 파일 또는 작업 폴더를 확인할 수 없습니다.");
pub(super) const INVALID:Fail=(Code::BAD_REQUEST,"직접 실행할 프로그램과 짧은 인자 목록을 지정하세요. 셸과 스크립트 입력은 허용되지 않습니다.");

pub(super) fn schema()->V{
    json!({"type":"object","properties":{"command":{"type":"string"},"cwd":{"type":"string"},
        "args":{"type":"array","maxItems":30,"items":{"type":"string"}}},
        "required":["command"],"additionalProperties":false})
}

fn safe(s:&str)->bool{
    !s.chars().any(|c|c.is_control()||matches!(c,'\u{2028}'..='\u{202e}'|'\u{2060}'..='\u{206f}'|
        '\u{200b}'..='\u{200f}'|'\u{061c}'|'\u{feff}'))
}

pub(super) fn run(job:&Arc<Job>,stop:watch::Receiver<bool>,token:String,args:V)->Result<V>{
    let doc=job.context()?;
    let cwd=config::folder(&doc["cwd"])?;
    if !matches!(text(&args["cwd"]),""|".")&&text(&args["cwd"])!=cwd{return Err(INVALID)}
    let executable=text(&args["command"]);
    let argv=rows(&args["args"]).iter().map(text).collect::<Vec<_>>();
    if !safe(executable)||!safe(&cwd)||argv.iter().any(|s|!safe(s)){return Err(INVALID)}
    let exe=trusted::resolve(executable).ok_or(INVALID)?;
    let cwd=Path::new(&cwd);
    let before=trusted::proof(cwd,&exe).ok_or(FAILED)?.0;
    let warning=audit::check(&exe,&argv)?;
    let isolated=settings::command_isolation()?;
    if isolated&&!cfg!(windows){return Err(ISOLATION)}
    let staged=isolated.then(||inputs::collect(cwd,&argv,&token)).transpose()?;
    let mode=match &staged{
        Some(files)=>format!("Windows AppContainer · 네트워크 권한 없음 · 임시 복사본만 사용\n승인하면 이 명령 전용 Windows 임시 프로필을 만들고 종료 시 정리합니다.\n입력 파일 {}",
            json!(files.keys().collect::<Vec<_>>())),
        None=>"허브 PC에서 실행 · 파일 변경과 네트워크 접근 가능".into(),
    };
    let title=format!("{mode}\n작업 폴더 {}\n실행 파일 {}\n인자 {}\n{warning} 출력은 모델에 전송됩니다.",
        cwd.display(),exe.display(),json!(argv));
    if title.encode_utf16().count()>1750||!safe(exe.to_str().ok_or(INVALID)?)||
        crate::redaction::clean(&title,&token)!=title{return Err(INVALID)}
    let expiry=job.approve_action(&title,"이번만 실행",&token,&stop)?
        .ok_or(DECLINED)?;
    static LIMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
    let _slot=LIMIT.try_acquire().map_err(|_|CONFLICT)?;
    let running={
        let _guard=approval::verify(job,&doc,&stop,"commandScope")?;
        let (after,_folder,_image)=trusted::proof(cwd,&exe).ok_or(FAILED)?;
        if before!=after||settings::command_isolation()?!=isolated{return Err(FAILED)}
        if let Some(expected)=&staged{
            if &inputs::collect(cwd,&argv,&token)?!=expected{return Err(CONFLICT)}
        }
        let check=||approved(job,&stop,expiry);
        check()?;
        process::start(&exe,cwd,&argv,staged.as_ref(),&check)?
    };
    running.finish(&token,job.cancel(),stop)
}

fn approved(job:&Job,stop:&watch::Receiver<bool>,expiry:std::time::Instant)->Result<()>{
    if *job.cancel().borrow()||*stop.borrow(){return Err(CONFLICT)}
    if std::time::Instant::now()>=expiry{return Err(approval::EXPIRED)}
    Ok(())
}
