use super::*;
mod doc;
mod project;
mod blocks;
mod store;
pub(super) use store::discard;
mod edit;
mod trash;
mod query;
#[path="references.rs"] mod lookup;
pub(crate) use lookup::references;
mod backup;
pub(crate) fn portable(id:&str,mut source:V)->Result<V>{
    let mut doc=Doc::new(json!({"id":id}),id,None)?;
    source["schema"]=json!("project-wiki-v1");
    backup::restore(&mut doc,&source)?;
    Ok(doc.v)
}
use doc::Doc;
const MISSING:Fail=(Code::NOT_FOUND,"문서가 삭제되었습니다.");
const LIMIT:Fail=(Code::BAD_REQUEST,"위키마다 문서를 100개까지 만들 수 있습니다.");
const LISTS:[&str;3]=["wiki","wikiTrash","wikiVersions"];
fn body(v:&V)->Result<&str>{
    v.as_str().filter(|s|s.encode_utf16().count()<=20000&&!s.contains('\0'))
        .ok_or((Code::BAD_REQUEST,"문서 본문은 20,000자 이내로 입력하세요."))
}
fn format(v:&V)->Result<&str>{
    match text(v){"markdown"|"html"=>Ok(text(v)),_=>Err(INVALID)}
}
fn value<'a>(params:&'a Params,key:&str)->&'a str{params.get(key).map_or("",String::as_str)}
pub(super) fn handle(path:&str,q:&Params,b:Option<&V>)->Result<V>{
    let id=value(q,"id");
    let view=value(q,"view");
    let project=path=="/api/project-wiki";
    let note=path=="/api/session-groups/note";
    if !project&&!note&&path!="/api/session-groups/wiki"{return Err(INVALID)}
    if b.is_some()&&matches!(view,"page"|"search"|"backup"){return Err(INVALID)}
    let (mut doc,save)=if project{project::open(id)?}else{store::open(id,b.is_some())?};
    let mut selected="home".to_owned();
    if let Some(input)=b{
        selected=if note{
            edit::note(&mut doc,input)?
        }else if project&&input["action"]=="import"{
            backup::restore(&mut doc,&input["backup"])?
        }else{
            edit::change(&mut doc,input)?
        };
    }
    let result=if note{
        json!({"ok":true,"note":doc.v["note"],"noteAt":doc.v["noteAt"]})
    }else if b.is_none()&&project&&view=="backup"{
        backup::export(&doc)?
    }else if b.is_none()&&!value(q,"history").is_empty(){
        query::history(&doc,value(q,"history"))?
    }else{
        query::read(&doc,q,&selected)?
    };
    if b.is_some(){save(&doc)?}
    Ok(result)
}
type Save=Box<dyn FnOnce(&Doc)->Result<()>>;
