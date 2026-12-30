use super::*;

pub fn load(doc:&mut Doc,src:&Source,token:&str)->Option<()> {
    let record=if src.agent=="structured"{
        disk::visible(&src.id).ok()?.1
    }else{
        crate::history::gemini::read(&Params::from([("id".into(),src.id.clone())]),false,true)?
    };
    doc.agent=text(&record["agent"]).to_owned();
    doc.info.cwd=text(&record["cwd"]).to_owned();
    doc.info.title=text(&record["title"]).chars().take(160).collect();
    doc.info.auto=record["internalSession"]==true;
    for row in rows(&record["messages"]) {
        if doc.info.first.is_empty() && row["role"]=="user" {
            doc.info.first=text(&row["text"]).chars().take(160).collect()
        }
        put(doc,row,token);
    }
    Some(())
}
