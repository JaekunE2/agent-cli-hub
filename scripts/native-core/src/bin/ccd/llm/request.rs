use super::*;

pub(super) async fn run(a:&Args,server:&network::Endpoint,mut body:V,think:V)->Result<()>{
    if a.has("image"){
        input::images(a,&mut body)?;
        if think=="low"{body["reasoning_effort"]=think}
        if a.has("json"){body["response_format"]=json!({"type":"json_object"})}
        let response=server.fetch("/v1/chat/completions",Some(&body)).await?;
        let row=&response["choices"][0];
        if !matches!(text(&row["finish_reason"]),""|"stop"){return Err(output::INCOMPLETE.into())}
        let mut out=output::Reply::default();
        out.write(text(&row["message"]["content"]),a)?;
        return out.finish(a,&response["usage"])
    }
    body["stream"]=json!(true);
    if a.has("json"){body["format"]=json!("json")}
    if !think.is_null(){body["think"]=think}
    let r=server.send("/api/chat",Some(&body)).await?;
    stream(a,r).await
}

async fn stream(a:&Args,mut response:reqwest::Response)->Result<()>{
    let mut pending=vec![];
    let mut out=output::Reply::default();
    let mut bytes=0;
    loop{
        let next=response.chunk().await.map_err(|_|output::INCOMPLETE)?;
        let eof=next.is_none();
        let data=next.as_deref().unwrap_or(b"\n");
        bytes+=data.len();
        if bytes>output::MAX{return Err(output::INCOMPLETE.into())}
        for fragment in data.split_inclusive(|b|*b==b'\n'){
            pending.extend_from_slice(fragment);
            if !fragment.ends_with(b"\n"){continue}
            if pending.trim_ascii().is_empty(){pending.clear();continue}
            let row=output::parse(&pending)?;
            pending.clear();
            out.write(text(&row["message"]["content"]),a)?;
            if row["done"]==true{
                if !matches!(text(&row["done_reason"]),""|"stop"){return Err(output::INCOMPLETE.into())}
                return out.finish(a,&row)
            }
        }
        if eof{return Err(output::INCOMPLETE.into())}
    }
}
