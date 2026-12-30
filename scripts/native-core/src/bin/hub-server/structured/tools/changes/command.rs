use super::*;
mod trusted;
mod process;
#[cfg(test)] mod tests;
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
    let title=format!("허브 PC에서 프로그램 실행\n작업 폴더 {}\n실행 파일 {}\n인자 {}\n파일 변경과 네트워크 접근이 가능하며 출력은 모델에 전송됩니다.",
        cwd.display(),exe.display(),json!(argv));
    if title.encode_utf16().count()>1750||!safe(exe.to_str().ok_or(INVALID)?)||
        crate::redaction::clean(&title,&token)!=title{return Err(INVALID)}
    if !job.approve_action(&title,"이번만 실행",&token,&stop)?{
        return Err((Code::FORBIDDEN,"명령을 승인하지 않아 실행하지 않았습니다."))
    }
    static LIMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
    let _slot=LIMIT.try_acquire().map_err(|_|CONFLICT)?;
    let running={
        let _guard=approval::verify(job,&doc,&stop,"commandScope")?;
        let (after,_folder,_image)=trusted::proof(cwd,&exe).ok_or(FAILED)?;
        if before!=after{return Err(FAILED)}
        process::start(&exe,cwd,&argv).ok_or(FAILED)?
    };
    running.finish(&token,job.cancel(),stop)
}
