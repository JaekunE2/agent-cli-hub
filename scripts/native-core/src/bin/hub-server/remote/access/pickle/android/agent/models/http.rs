use super::*;
pub(super) async fn ask(d:&V,input:&str,image:Option<&[u8]>)->Result<(String,u64,u64)>{
    let client=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(90)).connect_timeout(Duration::from_secs(4)).build().map_err(|_|MODEL)?;
    let model=if image.is_none()&&!text(&d["textModel"]).is_empty(){&d["textModel"]}else{&d["model"]};
    let mut messages=json!([{"role":"system","content":SYS},{"role":"user","content":input}]);
    let req=if d["kind"]=="ollama"{
        let u=reqwest::Url::parse(text(&d["url"])).map_err(|_|INVALID)?;
        if u.scheme()!="http"||u.path()!="/"||u.query().is_some()||u.fragment().is_some()||!u.username().is_empty()||
            u.password().is_some()||!matches!(u.host_str(),Some("127.0.0.1"|"localhost"|"[::1]"))||u.port().unwrap_or(0)<1024{return Err(DENY)}
        if let Some(raw)=image{messages[1]["images"]=json!([STANDARD.encode(raw)])}
        // Keep in-process suggestions CPU-only. GPU work must use a managed queue job.
        client.post(u.join("/api/chat").map_err(|_|MODEL)?)
            .json(&json!({"messages":messages,"model":model,"stream":false,"think":false,"format":schema::output(),
                "options":{"num_gpu":0,"temperature":0,"num_predict":400}}))
    }else{
        if image.is_some()||d["kind"]!="openai"||!matches!(text(&d["url"]).trim_end_matches('/'),""|"https://api.openai.com/v1"){return Err(DENY)}
        let api=std::env::var("OPENAI_API_KEY").map_err(|_|MODEL)?;
        client.post("https://api.openai.com/v1/chat/completions").bearer_auth(api)
            .json(&json!({"model":model,"messages":messages,"response_format":{"type":"json_schema",
                "json_schema":{"name":"phone_action","strict":true,"schema":schema::output()}}}))
    };
    let mut r=req.send().await.map_err(|_|MODEL)?;
    if !r.status().is_success(){return Err(MODEL)}
    let mut bytes=vec![];
    while let Some(c)=r.chunk().await.map_err(|_|MODEL)?{
        if bytes.len()+c.len()>65536{return Err(MODEL)}
        bytes.extend_from_slice(&c)
    }
    let v:V=serde_json::from_slice(&bytes).map_err(|_|MODEL)?;
    let (s,i,o)=if d["kind"]=="ollama"{(&v["message"]["content"],&v["prompt_eval_count"],&v["eval_count"])}
        else{(&v["choices"][0]["message"]["content"],&v["usage"]["prompt_tokens"],&v["usage"]["completion_tokens"])};
    Ok((text(s).into(),i.as_u64().unwrap_or(0),o.as_u64().unwrap_or(0)))
}
