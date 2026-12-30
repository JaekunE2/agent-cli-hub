use super::*;

pub(super) fn claude(doc:&V)->bool{
    doc["projectReceipt"].is_string()&&doc["agent"]=="claude"&&doc["account"]=="api"
        &&doc["projectReadOnly"]==true&&doc["allowReadTools"]==false
}
pub(super) async fn request(spec:&V)->Result<(V,Option<String>)>{
    if spec["agent"]=="claude-api"{
        if spec["manualLocal"]!=true||spec["text"].as_str().is_none_or(|s|s.encode_utf16().count()>18000){
            return Err(bad("허브 PC에서 Claude API 실행과 요청 길이를 확인하세요."))
        }
        return Ok((json!({"agent":"claude","account":"api","cwd":spec["cwd"],
            "model":spec["model"],"effort":spec["effort"]}),None))
    }
    let server=registry::get(text(&spec["serverId"])).await?;
    let url=network::base(text(&server["url"]),true)?;
    let model=text(&spec["model"]);
    if !rows(&server["models"]).contains(&spec["model"]){return Err(UNSUPPORTED)}
    let effort=match text(&spec["effort"]){""=>"auto",v=>v};
    if effort!="auto" && !rows(&network::efforts(&server,model).await?["efforts"]).contains(&spec["effort"]){
        return Err(UNSUPPORTED)
    }
    let request=json!({"agent":"local","cwd":spec["cwd"],"serverId":server["id"],"account":model,"effort":effort});
    Ok((request,Some(digest(url.as_bytes()))))
}
