use super::*;
// Only submitted replies have this marker. Never create another task or open a new chat.
pub(in crate::projects::edit::run) fn available(items:&V)->Vec<V>{
    let mut out=vec![];
    for p in rows(items){
        for t in rows(&p["tasks"]){
            let r=&t["lastRun"];
            if r["pendingDelivery"].is_string()&&r["apiChatId"].is_string()&&capacity::active(p,t)&&capacity::free(p,t){
                out.push(json!({"mode":"release","sessionId":r["apiChatId"],"deliveryId":r["pendingDelivery"],
                    "projectId":p["id"],"taskId":t["id"]}))
            }
        }
    }
    out
}
#[test]
fn only_held_responses_resume_after_a_slot_is_free(){
    let mut items=json!([{"id":"p","maxConcurrent":1,"tasks":[
        {"id":"a","stage":"doing","reviewStatus":"awaiting-input","lastRun":{
            "apiChatId":"saved","pendingDelivery":"card-A","apiState":"waiting"}},
        {"id":"b","stage":"doing"}
    ]}]);
    assert!(available(&items).is_empty());
    items[0]["tasks"][1]["stage"]=json!("done");
    assert_eq!(available(&items)[0]["sessionId"],"saved");
    items[0]["pausedAt"]=json!(1);
    assert!(available(&items).is_empty());
    items[0]["pausedAt"]=V::Null;
    items[0]["tasks"][0]["lastRun"]["pendingDelivery"]=V::Null;
    assert!(available(&items).is_empty());
}
