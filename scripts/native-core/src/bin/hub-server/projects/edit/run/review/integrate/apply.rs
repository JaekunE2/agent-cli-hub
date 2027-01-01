use super::*;
mod save;
mod final_review;
pub(super) fn run(h:&Hub,b:&V,item:&V)->Output{
    let prev=&item["preview"];
    let resolved=item["extra"]["answer"].is_object();
    let mut _pin=crate::git_review::integration_lock().ok_or_else(changed)?;
    let (_,raw)=transaction::open().map_err(deny)?;
    let (i,j)=record::find(&raw,b).map_err(deny)?;
    let p=&raw["projects"][i];
    let t=&p["tasks"][j];
    if !ticket::matches(p,item){return Err(changed())}
    let v=batch::plan(p,t,&prev["mergeTaskIds"])?;
    if &v!=prev||!resolved&&v["ready"]!=true||*h.stop.borrow(){return Err(changed())}
    let dir=text(&p["cwd"]);
    let branch=text(&v["branch"]);
    let (_,current_data)=transaction::open().map_err(deny)?;
    let (i,_)=record::find(&current_data,b).map_err(deny)?;
    if current_data["projects"][i]!=*p{return Err(changed())}
    let commit=if resolved{resolve::commit(h,p,t,&v,&item["extra"]).ok_or_else(changed)?}
        else if v["batch"].is_array(){batch::commit(dir,&v)
        .ok_or_else(||conflict("통합 커밋을 만들 수 없습니다. Git 사용자 설정과 검토한 파일을 확인하세요."))?}
        else if v["tree"].is_string(){resolve::clean::publish(dir,t,&v).ok_or_else(changed)?}
        else{text(&v["commit"]).to_owned()};
    let tip=commit.as_str();
    let head=text(&v["head"]);
    let timing=if v["already"]==true{None}else{Some(verify::diff(p,b,head,tip)?)};
    let result=if !rows(&v["checkIds"]).is_empty(){
        drop(_pin);
        let tested=verify::application(h,p,&v,if v["already"]==true{head}else{tip})?;
        _pin=crate::git_review::integration_lock().ok_or_else(changed)?;
        let (_,fresh)=transaction::open().map_err(deny)?;
        let (a,_)=record::find(&fresh,b).map_err(deny)?;
        if fresh["projects"][a]!=*p||batch::plan(p,t,&v["mergeTaskIds"])?!=v{return Err(changed())}
        Some(tested)
    }else{None};
    if v["already"]!=true{
        if *h.stop.borrow()||!repository::clean(dir)||repository::guard(dir,head).as_deref()!=Some(branch){return Err(changed())}
        git(dir,&["-c","merge.autostash=false","-c","submodule.recurse=false",
            "merge","--ff-only","--no-autostash","--no-overwrite-ignore","--no-edit","--no-stat",tip])
            .ok_or_else(||conflict("Git에서 반영되지 않았습니다. 작업 폴더와 브랜치를 확인하세요."))?;
    }
    let current=if v["already"]==true{head}else{tip};
    let review=final_review::read(dir,branch,current,!rows(&v["checkIds"]).is_empty(),&result);
    let next=save::mark(h,b,p,t,&v,&review,timing,result)?;
    if review["ok"]!=true{
        return Err(conflict("Git 반영 후 읽기 전용 최종 검토에서 변경이 발견되었습니다. 작업 카드를 확인하세요."))
    }
    drop(_pin);
    auto::trigger(h.clone(),&next);
    Ok(json!({"ok":true,"integrated":true,"already":v["already"],"tip":current,"finalReview":review}))
}
