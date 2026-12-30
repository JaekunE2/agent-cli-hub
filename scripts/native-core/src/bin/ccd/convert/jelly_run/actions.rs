use super::*;
fn arg(value:&V)->String{
    value.as_str().map(str::to_owned).unwrap_or_else(||value.to_string())
}
pub(super) async fn apply(b:&mut Browser,v:&View,a:&V,out:Option<&Path>)->Step<Option<Vec<u8>>>{
    let op=text(&a[0]);
    if op=="wait"{
        let label=arg(&a[1]);
        timeout(Duration::from_secs(15),async{
            loop{
                if b.view().await.is_ok_and(|s|s.label(&label,0).is_some()||s.screen.lines().any(|l|l==label)){break}
                sleep(Duration::from_millis(160)).await;
            }
        }).await.map_err(|_|"대기 문구를 찾지 못했습니다.")?;
        return Ok(None)
    }
    let n=if op=="save"{a[2].as_u64().unwrap_or(0) as usize}else{0};
    let node=match a[1].as_u64(){
        Some(k)=>v.fields.get(k as usize).filter(|_|n==0).map(|f|f.node),
        None=>v.label(text(&a[1]),n)
    }.ok_or("요청한 항목이 화면에 없습니다.")?;
    if v.fields.iter().any(|c|c.node==node&&c.details["disabled"]==true){return Err("선택한 항목이 비활성 상태입니다.")}
    match op{
        "fill"=>b.fill(node,&arg(&a[2])).await?,
        "select"=>{
            let f=v.fields.iter().find(|c|c.node==node).ok_or("선택 항목을 확인하세요.")?;
            b.select(f,&arg(&a[2])).await?
        }
        "click"=>b.click(node).await?,
        "save"=>{
            let ext=out.and_then(Path::extension).and_then(|s|s.to_str()).ok_or("출력 확장자가 필요합니다.")?;
            return b.download(node,ext).await.map(Some)
        }
        _=>return Err("지원하지 않는 단계입니다.")
    }
    Ok(None)
}
