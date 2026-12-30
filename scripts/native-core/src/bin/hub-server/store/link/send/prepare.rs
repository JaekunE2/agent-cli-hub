use super::*;
pub(super) async fn message(item:V,b:V)->Result<(V,String),Fail>{
    spawn_blocking(move||{
        for key in ["file","prompt"]{
            if !b[key].is_null()&&!b[key].is_string(){return Err(invalid())}
        }
        let name=text(&b["file"]);
        let files=outputs::list(&item)?;
        let mut list=rows(&files["views"]).iter().chain(rows(&files["data"])).filter(|f|name.is_empty()||f["name"]==name);
        let file=list.next().ok_or_else(||fail(Code::NOT_FOUND,"선택한 산출물이 없습니다."))?;
        if !name.is_empty()&&list.next().is_some(){return Err(changed())}
        let path=text(&file["path"]);
        let default=format!("[{}] 결과물을 확인하고 요약·분석해 주세요.",text(&item["name"]));
        let prompt=text(&b["prompt"]).trim();
        let prompt=if prompt.is_empty(){&default}else{prompt};
        Ok((json!(path),format!("\"{path}\" {prompt}")))
    }).await.map_err(|_|unavailable())?
}
