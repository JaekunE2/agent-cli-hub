use super::*;

pub(crate) async fn context(server:&V,model:&str)->Option<u64>{
    let id=text(&server["id"]).to_owned();
    let perf=tokio::task::spawn_blocking(performance).await.ok().and_then(Result::ok);
    limit(perf.as_ref().and_then(|p|p[&id]["maxContextTokens"].as_u64()),
        server["contextLengths"][model].as_u64())
}

fn limit(setting:Option<u64>,available:Option<u64>)->Option<u64>{
    setting.filter(|n|(1..=4_194_304).contains(n)).into_iter()
        .chain(available.filter(|n|*n>0)).min()
}

#[test]
fn smaller_context_is_used(){
    assert_eq!(limit(None,None),None);
    assert_eq!(limit(Some(16_384),Some(8_192)),Some(8_192));
    assert_eq!(limit(Some(1024),Some(8_192)),Some(1024));
    assert_eq!(limit(Some(0),Some(8_192)),Some(8_192));
    assert_eq!(limit(Some(4096),None),Some(4096));
}

pub fn update(id: &str, b: &V) -> Result<V> {
    if id.is_empty() || !registry::servers()?.iter().any(|s| s["id"] == id) { return Err(UNKNOWN) }
    let file = File::open(PERF)?;
    let mut all = object(&file)?;
    let mut next = all.get(id).cloned().unwrap_or(json!({}));
    if !next.is_object() { return Err(IO) }
    if (1..=200).contains(&text(&b["model"]).encode_utf16().count()) {
        next["model"] = b["model"].clone();
    }
    if matches!(text(&b["effort"]),"auto"|"off"|"on"|"low"|"medium"|"high"|"xhigh"|"max") {
        next["effort"] = b["effort"].clone();
    }
    if let Some(value)=b.get("maxContextTokens"){
        if value.is_null(){
            next.as_object_mut().ok_or(IO)?.remove("maxContextTokens");
        }else{
            let Some(n @ 1..=4_194_304)=value.as_u64() else{return Err(bad("컨텍스트 한도는 1~4,194,304 사이의 정수로 지정하세요."))};
            next["maxContextTokens"]=json!(n);
        }
    }
    if next.as_object().ok_or(IO)?.is_empty() {
        all.as_object_mut().ok_or(IO)?.remove(id);
    } else {
        all[id] = next;
    }
    file.save(&all)?;
    Ok(json!({"perf":all,"settings":all[id]}))
}
