use super::files;
use axum::{
    body::{Body, HttpBody, to_bytes},
    extract::Request,
    http::{StatusCode, header},
    middleware::Next,
    response::{IntoResponse, Response},
};
use std::{borrow::Cow, collections::HashMap, env, sync::LazyLock};
mod markup;
mod script;

type Dict=HashMap<String,String>;
const MAX_JSON_BODY:usize=262_144;
static EN:LazyLock<Option<Dict>>=LazyLock::new(||{
    let configured=env::var("ACH_LANG").ok().filter(|s|!s.is_empty()).or_else(||{
        let raw=files::disk("config.json")?;
        let cfg:serde_json::Value=serde_json::from_slice(&raw).ok()?;
        cfg["lang"].as_str().filter(|s|!s.is_empty()).map(str::to_owned)
    });
    if !configured.map_or_else(system_english,|s|!s.to_lowercase().starts_with("ko")){return None}
    serde_json::from_slice(&files::disk("i18n/en.json")?).ok()
});
fn system_english()->bool{
    #[cfg(windows)]{
        #[link(name="kernel32")]
        extern "system"{fn GetUserDefaultUILanguage()->u16;}
        unsafe{GetUserDefaultUILanguage()&1023!=18}
    }
    #[cfg(not(windows))]
    { !env::var("LANG").unwrap_or_default().starts_with("ko") }
}
pub fn language()->&'static str{if EN.is_some(){"en"}else{"ko"}}
pub(crate) fn fixed_label(s:&str)->Option<String>{EN.as_ref()?.get(s).cloned()}

fn plugin_id(path:&str)->Option<&str>{
    let (id,_)=path.strip_prefix("plugins/")?.split_once('/')?;
    if id.is_empty()||!id.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'||b==b'_'){return None}
    Some(id)
}
fn overlay_dict(base:&Dict,raw:&[u8])->Option<Dict>{
    let val:serde_json::Value=serde_json::from_slice(raw).ok()?;
    let obj=val.as_object()?;
    if obj.is_empty(){return None}
    let mut merged=base.clone();
    for (k,v) in obj{
        if let Some(s)=v.as_str(){merged.insert(k.clone(),s.to_owned());}
    }
    Some(merged)
}
fn merged_dict<'a>(path:&str,base:&'a Dict)->Cow<'a,Dict>{
    let Some(id)=plugin_id(path)else{return Cow::Borrowed(base)};
    let Some(raw)=files::disk(&format!("plugins/{id}/i18n/en.json"))else{return Cow::Borrowed(base)};
    overlay_dict(base,&raw).map_or(Cow::Borrowed(base),Cow::Owned)
}
fn localize_with_dict(url:&str,bytes:Vec<u8>,dict:&Dict)->Option<Vec<u8>>{
    let lower=url.to_ascii_lowercase();
    let is_html=url=="/"||lower.ends_with(".html")||lower.ends_with(".htm");
    let is_js=lower.ends_with(".js");
    if !is_html&&!is_js{return Some(bytes)}
    let text=std::str::from_utf8(&bytes).ok()?;
    let out=if is_html{
        let mut rest=text;
        let mut out=String::new();
        while let Some((before,tag))=rest.split_once("<script"){
            let (attr,body)=tag.split_once('>')?;
            let (js,after)=body.split_once("</script>")?;
            markup::write(&mut out,before,0,dict);
            out.push_str("<script");
            out.push_str(attr);
            out.push('>');
            script::write(&mut out,js,dict);
            out.push_str("</script>");
            rest=after;
        }
        markup::write(&mut out,rest,0,dict);
        out.replacen("<html lang=\"ko\"","<html lang=\"en\"",1)
    }else{
        let mut out=String::with_capacity(text.len());
        script::write(&mut out,text,dict);
        out
    };
    Some(out.into_bytes())
}

// Only translate registered UI files. User text, paths and responses never enter this function.
pub fn localize_for(path:&str,url:&str,bytes:Vec<u8>)->Option<Vec<u8>>{
    let Some(base)=EN.as_ref()else{return Some(bytes)};
    let dict=merged_dict(path,base);
    localize_with_dict(url,bytes,&dict)
}

pub(crate) fn translate_msg(s:&str,dict:&Dict)->String{
    if s.chars().any(|c|('가'..='힣').contains(&c)){
        if let Some(tr)=dict.get(s.trim()){
            let lead=&s[..s.len()-s.trim_start().len()];
            let trail=&s[s.trim_end().len()..];
            return format!("{lead}{tr}{trail}")
        }
    }
    let mut out=String::with_capacity(s.len());
    markup::write(&mut out,s,0,dict);
    out
}
fn translate_json_value(val:&mut serde_json::Value,dict:&Dict)->bool{
    let Some(obj)=val.as_object_mut()else{return false};
    let mut changed=false;
    for key in ["error","note","warning","hint"]{
        if let Some(serde_json::Value::String(s))=obj.get_mut(key){
            let next=translate_msg(s,dict);
            if next!=*s{*s=next;changed=true}
        }
    }
    if let Some(serde_json::Value::Array(steps))=obj.get_mut("steps"){
        for item in steps{
            if let serde_json::Value::String(s)=item{
                let next=translate_msg(s,dict);
                if next!=*s{*s=next;changed=true}
            }
        }
    }
    changed
}
pub async fn translate_api(req:Request,next:Next)->Response{
    let Some(dict)=EN.as_ref()else{return next.run(req).await};
    let res=next.run(req).await;
    let is_json=res.headers().get(header::CONTENT_TYPE)
        .and_then(|v|v.to_str().ok())
        .is_some_and(|ct|ct.trim_start().get(..16).is_some_and(|p|p.eq_ignore_ascii_case("application/json")));
    if !is_json{return res}
    let content_length=res.headers().get(header::CONTENT_LENGTH);
    if let Some(len)=content_length{
        let within=len.to_str().ok().and_then(|s|s.trim().parse::<u64>().ok())
            .is_some_and(|n|n<=MAX_JSON_BODY as u64);
        if !within{return res}
    }
    let hint=res.body().size_hint();
    if hint.lower()>MAX_JSON_BODY as u64
        ||hint.upper().is_some_and(|u|u>MAX_JSON_BODY as u64)
        ||hint.upper().is_none()&&content_length.is_none(){
        return res
    }
    let (mut parts,body)=res.into_parts();
    let Ok(raw)=to_bytes(body,MAX_JSON_BODY).await else{
        return (StatusCode::INTERNAL_SERVER_ERROR,[(header::CONTENT_TYPE,"application/json")],
            r#"{"ok":false,"error":"Failed to read JSON response."}"#).into_response()
    };
    let Ok(mut val)=serde_json::from_slice::<serde_json::Value>(&raw)else{
        return Response::from_parts(parts,Body::from(raw))
    };
    if translate_json_value(&mut val,dict){
        if let Ok(bytes)=serde_json::to_vec(&val){
            parts.headers.remove(header::CONTENT_LENGTH);
            return Response::from_parts(parts,Body::from(bytes))
        }
    }
    Response::from_parts(parts,Body::from(raw))
}

#[cfg(test)]
mod tests{
    use super::*;
    use serde_json::json;

    #[test]
    fn base_js_and_plugin_overlay_precedence(){
        let base=Dict::from([
            ("새 요청".into(),"New request".into()),
            ("취소".into(),"Cancel".into()),
        ]);
        let js="const a='새 요청';const b='취소';const c='플러그인';".as_bytes().to_vec();
        let base_out=String::from_utf8(localize_with_dict("/plugins/demo/ui.js",js.clone(),&base).unwrap()).unwrap();
        assert_eq!(base_out,"const a='New request';const b='Cancel';const c='플러그인';");

        let extra=r#"{"새 요청":"Plugin request","플러그인":"Plugin only","bad":123}"#.as_bytes();
        let merged=overlay_dict(&base,extra).unwrap();
        let overlay_out=String::from_utf8(localize_with_dict("/plugins/demo/ui.js",js,&merged).unwrap()).unwrap();
        assert_eq!(overlay_out,"const a='Plugin request';const b='Cancel';const c='Plugin only';");

        assert_eq!(plugin_id("plugins/my_plugin-1/ui.js"),Some("my_plugin-1"));
        assert_eq!(plugin_id("plugins/../secret/ui.js"),None);
        assert_eq!(plugin_id("plugins/a.b/ui.js"),None);
        assert_eq!(plugin_id("plugins//ui.js"),None);
        assert_eq!(plugin_id("public/app.js"),None);
    }

    #[test]
    fn html_sets_lang_and_translates_markup_and_script(){
        let dict=Dict::from([
            ("허브".into(),"Hub".into()),
            ("취소".into(),"Cancel".into()),
        ]);
        let html=r#"<!doctype html><html lang="ko"><body><h1>허브</h1><script>const label='취소';</script></body></html>"#.as_bytes().to_vec();
        for url in ["/","/page.html","/panel.htm"]{
            let out=String::from_utf8(localize_with_dict(url,html.clone(),&dict).unwrap()).unwrap();
            assert!(out.contains(r#"<html lang="en">"#),"{url}: {out}");
            assert!(out.contains("<h1>Hub</h1>"),"{url}: {out}");
            assert!(out.contains("const label='Cancel';"),"{url}: {out}");
        }
    }

    #[test]
    fn translate_json_value_limits_fields(){
        let dict=Dict::from([
            ("오류".into(),"Error".into()),
            ("참고".into(),"Note".into()),
            ("주의".into(),"Warning".into()),
            ("도움".into(),"Hint".into()),
            ("단계".into(),"Step".into()),
            ("허브".into(),"Hub".into()),
        ]);
        let mut val=json!({
            "error":"오류",
            "note":" 참고 ",
            "warning":"주의",
            "hint":"도움",
            "steps":["단계",42,"오류"],
            "text":"오류",
            "content":"허브",
            "cwd":"C:/허브",
            "prompt":"참고",
            "messages":[{"error":"오류","text":"주의"}]
        });
        assert!(translate_json_value(&mut val,&dict));
        assert_eq!(val["error"],"Error");
        assert_eq!(val["note"]," Note ");
        assert_eq!(val["warning"],"Warning");
        assert_eq!(val["hint"],"Hint");
        assert_eq!(val["steps"],json!(["Step",42,"Error"]));
        assert_eq!(val["text"],"오류");
        assert_eq!(val["content"],"허브");
        assert_eq!(val["cwd"],"C:/허브");
        assert_eq!(val["prompt"],"참고");
        assert_eq!(val["messages"],json!([{"error":"오류","text":"주의"}]));

        let mut untouched=json!({"text":"오류","cwd":"C:/허브"});
        assert!(!translate_json_value(&mut untouched,&dict));
    }
}
