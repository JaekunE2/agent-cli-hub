use super::*;

fn normalized(v:&V)->Option<V>{
    if !text(&v["url"]).contains("://"){return None}
    let mut out=registry::source(v["url"].as_str()?)?;
    out["url"].as_str()?;
    let adapter=v.get("adapter").map_or(Some("hub"),V::as_str)?;
    if !matches!(adapter,"hub"|"array"|"items"|"github"){return None}
    out["adapter"]=json!(adapter);
    Some(out)
}
pub async fn adapters(h:HeaderMap)->Reply{
    local(&h)?;
    let store=disk::load().await?;
    Ok(Json(json!({"sources":rows(&store["sources"]).iter().filter_map(normalized).collect::<Vec<_>>()})))
}
pub async fn change(h:HeaderMap,method:Method,Json(input):Json<V>)->Reply{
    local(&h)?;
    let adding=method==Method::POST;
    let preview=input["preview"]==true;
    if !adding&&preview{return Err(invalid())}
    let source=spawn_blocking(move||{
        let mut v=registry::source(input["source"].as_str()?)?;
        if let Some(a)=input.get("adapter"){
            v["adapter"]=a.clone();
            v=normalized(&v)?;
        }
        Some(v)
    }).await.map_err(|_|unavailable())?.ok_or_else(invalid)?;
    let field=["url","owner","repo","path"].into_iter().find(|k|source[*k].is_string()).ok_or_else(invalid)?;
    let matches=move|s:&V,src:&V|if field=="url"{
        normalized(s).is_some_and(|v|v["url"]==src["url"])
    }else{s[field]==src[field]};
    let old=if preview{None}else{
        rows(&disk::load().await?["sources"]).iter().find(|s|matches(s,&source)).cloned()
    };
    let mut result=json!({"ok":true});
    if adding{
        let entries=match field{
            "owner"=>feed::owner(text(&source["owner"])).await.and_then(|v|v.as_array().cloned()),
            "repo"=>Some(vec![source.clone()]),
            _=>feed::registry(source.clone()).await.map(|(entries,_)|entries),
        }.ok_or_else(invalid)?;
        result["count"]=json!(entries.len());
        if preview{
            result["names"]=json!(entries.iter().take(5).map(|e|e["name"].as_str()
                .filter(|s|!s.is_empty()).unwrap_or(text(&e["repo"]))).collect::<Vec<_>>());
            return Ok(Json(result))
        }
    }
    disk::update("apps.json",move|store|{
        let list=store["sources"].as_array_mut().ok_or_else(unavailable)?;
        if list.iter().find(|s|matches(s,&source))!=old.as_ref(){
            return Err(fail(Code::CONFLICT,"연결 확인 중 목록이 변경됐습니다. 다시 확인하세요."))
        }
        list.retain(|s|!matches(s,&source));
        if adding{list.push(source)}
        Ok(())
    }).await?;
    asset::reset().await;
    Ok(Json(result))
}
