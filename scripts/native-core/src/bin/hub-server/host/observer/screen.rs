use super::*;

pub(super) async fn read(client:&reqwest::Client,port:u16,key:&str,t:&Target)->Option<V>{
    extract(&capture(client,port,key,t).await?,t)
}

pub(super) async fn capture(client:&reqwest::Client,port:u16,key:&str,t:&Target)->Option<V>{
    let response=client.get(format!("http://127.0.0.1:{port}/screen"))
        .header("x-token",key).timeout(Duration::from_millis(400))
        .query(&[("id",t.id.as_str()),("lines","8"),("input","1"),
            ("expectedStartedAt",&t.started.to_string()),("expectedSessionId",&t.session),
            ("expectedConsolePid",&t.pid.to_string())])
        .send().await.ok()?.error_for_status().ok()?;
    if response.content_length()?>64*1024{return None}
    response.json::<V>().await.ok()
}

pub(super) fn extract(body:&V,target:&Target)->Option<V>{
    if body["ok"]!=true||Target::from_row(body).as_ref()!=Some(target){return None}
    // inputLines is the visible VT surface. Never parse scrollback, chat text or raw bytes.
    let rows=body["inputLines"].as_array()?;
    if rows.len()>8||!rows.iter().all(V::is_string){return None}
    let lines:Vec<_>=rows.iter().filter_map(V::as_str).map(str::trim).filter(|l|!l.is_empty()).collect();
    let mut observed=footer(&lines,&target.agent);
    observed.as_object_mut()?.retain(|k,_|matches!(k.as_str(),"model"|"effort"));
    Some(observed)
}

#[path="footer.rs"] mod footer;
use footer::footer;
