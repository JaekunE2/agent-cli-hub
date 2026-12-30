use super::*;

pub fn check(b:&V)->Result<()> {
    if b.get("caller").is_some_and(|v|v!="user") || b["cooperation"]==true ||
        (b["reviewWithMain"]==true)!=(!b["expectedStartedAt"].is_null()) || num(&b["depth"])!=0 {return Err(cli::DENIED)}
    let q=text(&b["question"]).trim();
    if q.is_empty() || q.chars().count()>6000 {return Err(bad("질문은 1~6000자로 입력하세요."))}
    Ok(())
}
pub fn prepare(b:V,token:&str,target:Option<resolve::Target>,delegated:bool)->Result<Arc<jobs::Call>> {
    let agent=text(&b["agent"]);
    let q=text(&b["question"]).trim();
    let question=crate::redaction::clean(q,token);
    let selected=crate::redaction::clean(&text(&b["selectedText"]).trim().chars().take(2400).collect::<String>(),token);
    let content=if selected.is_empty(){question.clone()}else{format!("Quoted text:\n{selected}\n\nQuestion:\n{question}")};
    let acct=text(&b["account"]);
    let local=agent=="local";
    let account=if local{text(&b["model"])}else if acct.is_empty() || acct==format!("__cli__:{agent}") {"default"}else{acct};
    let account=if matches!(agent,"agy"|"cursor") && account=="default" {"local"} else{account};
    let label=if let Some(target)=&target {target.label.clone()}else{
        let entries=cli::accounts(agent)?;
        let entry=entries.iter().find(|v|v["id"]==account).ok_or(UNSUPPORTED)?;
        text(&entry["label"]).to_owned()
    };
    let job_id=uuid()?;
    let mut row=history::base(&b,&b,text(&b["callId"]))?;
    let t=now();
    row["ok"]=json!(true);
    row["status"]=json!("running");
    row["jobId"]=json!(job_id);
    row["accountId"]=json!(if local{acct}else{account});
    row["accountLabel"]=json!(label);
    row["question"]=json!(question);
    row["reply"]=json!("");
    row["error"]=json!("");
    row["ts"]=json!(t);
    row["startedAt"]=json!(t);
    row["native"]=json!(false);
    if delegated{row["cooperation"]=json!(true)}
    if !selected.is_empty() && num(&b["referenceIndex"])>0 {
        row["referenceText"]=json!(selected);
        row["referenceIndex"]=b["referenceIndex"].clone();
    }
    if history::valid(text(&b["compareId"]),"cmp-"){row["compareId"]=b["compareId"].clone()}
    if !local {cli::options(&mut row,&b)?;}
    let cwd=target.and_then(|t|t.cwd);
    let doc=json!({"id":job_id,"agent":agent,"status":"working","allowReadTools":cwd.is_some(),
        "cwd":cwd,"projectReadOnly":true,
        "account":account,"model":row["model"],"serverId":if acct.is_empty(){"default"}else{acct},"effort":row["effort"],
        "messages":[{"role":"user","text":content}]});
    jobs::start(runtime::detached(doc,false,true)?,row)
}
