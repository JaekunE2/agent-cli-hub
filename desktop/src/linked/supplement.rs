use std::{io::{BufRead,BufReader,Write},process::{Command,Stdio}};
use tauri::WebviewWindow;

#[tauri::command]
pub async fn supplement_hub(window:WebviewWindow, categories:Vec<String>)->Result<String,String>{
    if !crate::integrity::packaged() || super::active().is_some() || crate::hub::side(){
        return Err("기본 설치본에서만 누락 파일을 가져올 수 있습니다.".into());
    }
    if categories.is_empty() || categories.len()>6 || categories.iter().any(|s|
        !matches!(s.as_str(),"gpu"|"gpu-private"|"google"|"teams"|"calendar"|"schedules"|"vault")){
        return Err("가져올 항목을 선택하세요.".into());
    }
    let Some(picked)=crate::bridge::pick_folder(window.clone(),None).await? else{
        return Ok("폴더 선택을 취소했습니다.".into())
    };
    let src=super::folder(&picked)?;
    let dir=crate::backend::directory()?;
    tauri::async_runtime::spawn_blocking(move||{
        let exe=crate::integrity::importer(dir.parent().ok_or("설치 경로 오류")?)
            .map_err(|_|"가져오기 도구의 무결성을 확인하세요.")?;
        let mut cmd=Command::new(exe);
        #[cfg(windows)]{
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        let mut child=cmd.arg("--supplement").arg(categories.join(",")).arg(src).current_dir(dir)
            .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn()
            .map_err(|_|"가져오기 도구를 실행할 수 없습니다.")?;
        let mut line=String::new();
        let _=BufReader::new(child.stdout.take().unwrap()).read_line(&mut line);
        let v:serde_json::Value=serde_json::from_str(&line).unwrap_or_default();
        let n=v["files"].as_u64().unwrap_or(0);
        let report=v["summary"].as_str().unwrap_or("");
        let apply=n>0 && crate::tray::dialog::confirm_import(&window,&format!(
            "{report}\n\n신뢰하는 원본인지 확인하세요. 기존 파일을 유지하고 누락 파일 {n}개를 이 PC의 설치본에 추가할까요?"));
        let mut input=child.stdin.take().unwrap();
        let sent=!apply||input.write_all(b"APPLY\n").is_ok();
        drop(input);
        if !child.wait().is_ok_and(|s|s.success())||!sent||report.is_empty(){
            return Err("가져오기 실패. 원본 형식과 경로, 대상 변경 여부를 확인하세요.".to_owned())
        }
        Ok(if apply{format!("파일 {n}개 추가\n{}",report.replace("추가 예정","추가"))}
           else{format!("변경 없음\n{report}")})
    }).await.map_err(|_|"가져오기 작업이 중단됐습니다.")?
}
