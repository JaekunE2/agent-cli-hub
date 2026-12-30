use super::*;
use runtime::Job;
mod stream;
mod prompt;
mod wire;
pub(crate) mod omh_guard;
pub use prompt::usable;
const HTTP: Fail = (Code::BAD_GATEWAY,"등록된 모델 서버가 응답하지 않습니다. 연결 상태를 확인하세요.");
const FORMAT: Fail = (Code::BAD_GATEWAY,"모델 응답 형식이 맞지 않거나 스트림이 중단됐습니다.");

pub async fn call(h: &Hub,job: &Arc<Job>) -> Result<()> {
    job.phase("connecting")?;
    let c = job.model_input()?;
    if c["agent"] != "local" {return cli::reply(h,job,c).await}
    let model = text(&c["account"]);
    let server_id = text(&c["serverId"]).to_owned();
    let server = registry::get(&server_id).await?;
    if !rows(&server["models"]).iter().any(|m|m==model) {return Err(bad("모델을 찾을 수 없습니다."))}
    let raw = text(&server["url"]);
    let base = network::base(raw,c["projectServer"].is_string() || c["reviewServer"].is_string())?;
    for key in ["projectServer","reviewServer"]{
        if c[key].is_string() && c[key]!=crate::schedule::storage::digest(base.as_bytes()){return Err(CONFLICT)}
    }
    let path = if server["protocol"]=="openai" {""} else {"/v1"};
    let endpoint = format!("{base}{path}/chat/completions");
    let client = network::client(180)?;
    let local = c["allowReadTools"] != false && network::base(raw,true).is_ok();
    let omh = spawn_blocking(settings::omh_flags).await.unwrap_or_default();
    let max_ctx = spawn_blocking(move || {
        settings::performance().ok().and_then(|p| wire::server_max_ctx(&p, &server_id))
    }).await.ok().flatten();
    let idle_timeout = omh.stream_watchdog.then_some(Duration::from_secs(60));
    let mut repeat_tracker = omh.repeat_tool_reminder.then(omh_guard::RepeatToolTracker::default);
    let mut cache_guard = omh.prompt_cache_guard.then(omh_guard::CachePrefixGuard::default);
    let spill_dir = omh.spill_pruner.then(omh_guard::default_spill_dir);
    let mut scope = tools::Scope::new(h,&c,job.remote(),local);
    let review=scope.enable_reviews(h,job,&c,&server);
    let char_budget = omh_guard::prompt_char_budget(max_ctx);
    let mut messages = prompt::build_with_budget(&c,&h.auth.token,local,review,char_budget);
    scope.resources(h,job,&mut messages).await;
    images::attach(&c,&server,&mut messages).await?;
    scope.reference(job,&c,&mut messages).await?;
    let mut body=wire::body_with_ctx(&c,&server,model,max_ctx);
    if local {body["tools"] = V::Array(scope.schemas())}
    let rounds=wire::rounds(&scope).await?;
    let mut prior=false;
    let mut used=0usize;
    for n in 0..=rounds {
        let finish=n==rounds||used>=scope.limit();
        if finish{wire::finish(&mut body,&mut messages)?}
        else if let Some(guard)=cache_guard.as_mut(){
            let tools_json=body.get("tools").map(V::to_string).unwrap_or_default();
            let _ok=guard.check(omh_guard::extract_system_prompt(&messages),&tools_json);
        }
        job.phase("connecting")?;
        body["messages"] = V::Array(messages);
        let response = client.post(endpoint.as_str()).json(&body).send().await.map_err(wire::network)?;
        if !response.status().is_success() {return Err(wire::status(response.status().as_u16()))}
        let mut result = stream::read_with_timeout(response,job,prior,idle_timeout).await?;
        // One text-only recovery for an empty, completed local turn. Never
        // replay an action or an interrupted request, even after a tool ran.
        if result.calls.is_empty()&&result.text.is_empty()&&!finish&&!scope.restricted(){
            if *job.cancel().borrow(){return Err(CONFLICT)}
            job.phase("retry")?;
            body.as_object_mut().ok_or(FORMAT)?.remove("tools");
            body["messages"].as_array_mut().ok_or(FORMAT)?.push(json!({"role":"user",
                "content":"Give a short final answer. Report only verified results and any unfinished work. Do not call tools."}));
            let reply=client.post(endpoint.as_str()).json(&body).send().await.map_err(wire::network)?;
            if !reply.status().is_success(){return Err(wire::status(reply.status().as_u16()))}
            result=stream::read_with_timeout(reply,job,prior,idle_timeout).await?;
            if !result.calls.is_empty(){return Err(FORMAT)}
        }
        if result.calls.is_empty() {
            return if result.text.trim().is_empty() {Err(FORMAT)} else {Ok(())}
        }
        if finish||used+result.calls.len()>scope.limit(){break}
        used+=result.calls.len();
        prior|=!result.text.is_empty();
        messages = std::mem::take(body["messages"].as_array_mut().ok_or(FORMAT)?);
        messages.push(json!({"role":"assistant","content":result.text,"tool_calls":result.calls}));
        for call in result.calls {
            let mut output = scope.run(job,&call).await?;
            if let Some(dir)=spill_dir.as_deref(){
                let pruned=omh_guard::prune_tool_result(&output,omh_guard::DEFAULT_SPILL_THRESHOLD,dir);
                if pruned["spilled"]==true{output=pruned.to_string()}
            }
            if let Some(tracker)=repeat_tracker.as_mut(){
                if let Some(reminder)=tracker.record(text(&call["function"]["name"]),text(&call["function"]["arguments"])){
                    output.push('\n');
                    output.push_str(&reminder);
                }
            }
            messages.push(json!({"role":"tool","tool_call_id":call["id"],"content":output}));
        }
    }
    Err(bad("도구의 반복 한도에 도달했습니다. 범위를 좁혀 다시 요청하세요."))
}
