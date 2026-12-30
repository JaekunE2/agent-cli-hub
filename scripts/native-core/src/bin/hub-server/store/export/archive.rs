use super::*;
use crate::{archive::file,library::files};
use std::io::{self,Read,Write};
use zip::{ZipWriter,write::SimpleFileOptions};

fn changed()->Fail{fail(Code::CONFLICT,"내보내는 중 원본 파일이 변경되었습니다. 다시 시도하세요.")}
fn failed()->Fail{bad("앱 ZIP을 만들 수 없습니다. 경로와 저장 공간을 확인하세요.")}

pub(super) fn build(app:&V,job:&job::Job)->Result<tempfile::NamedTempFile,Fail>{
    job.update(json!({"stage":"scan","stageLabel":"공유할 파일 확인 중","percent":8}));
    let (entries,skipped)=scan::collect(app,job.view()["includeOutputs"]==true)?;
    let (manifest,readme)=portable::docs(app)?;
    let bytes=entries.iter().map(|e|e.2).sum::<u64>()+(manifest.len()+readme.len()) as u64;
    if bytes>200*1024*1024{return Err(bad("압축 전 용량은 200 MiB까지 지원합니다."))}
    let total=entries.len()+2;
    job.update(json!({"filesTotal":total,"skippedLarge":skipped,"stage":"zip","percent":15,
        "stageLabel":"공유용 ZIP 만드는 중"}));
    let mut file=tempfile::NamedTempFile::new_in(job.dir()).map_err(|_|failed())?;
    let mut zip=ZipWriter::new(&mut file);
    let opts=SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    let id=text(&app["id"]);
    for (name,body) in [("app.json",manifest),("SHARE_README.md",readme)]{
        zip.start_file(format!("{id}/{name}"),opts).map_err(|_|failed())?;
        zip.write_all(&body).map_err(|_|failed())?;
    }
    let mut prior=15;
    for (i,(path,name,size)) in entries.into_iter().enumerate(){
        if !files::directory(path.parent().ok_or_else(changed)?).unwrap_or(false){return Err(changed())}
        let src=file::checked(&path,size).ok_or_else(changed)?;
        zip.start_file(format!("{id}/{name}"),opts).map_err(|_|failed())?;
        if io::copy(&mut src.take(size+1),&mut zip).map_err(|_|failed())?!=size{return Err(changed())}
        let percent=15+(i+3)*79/total;
        if percent>prior{
            job.update(json!({"filesDone":i+3,"percent":percent}));
            prior=percent;
        }
    }
    job.update(json!({"stage":"save","stageLabel":"저장 중","filesDone":total,"percent":96}));
    zip.finish().map_err(|_|failed())?;
    Ok(file)
}
