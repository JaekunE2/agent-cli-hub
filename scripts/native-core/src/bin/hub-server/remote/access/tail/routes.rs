use super::*;
#[derive(PartialEq,Eq,Debug,Clone,Copy)]
pub(super) enum Route{Free,Own,Legacy,Shared}
pub(super) fn inspect(c:&V,host:&str,port:u16,funnel:bool)->Route{
    use Route::*;
    if !c.is_object()||["Web","TCP","AllowFunnel"].iter().any(|k|!c[k].is_null()&&!c[k].is_object()){return Shared}
    let name=format!("{host}:{port}");
    let suffix=format!(":{port}");
    let has=|k:&str|c[k].as_object().is_some_and(|obj|obj.keys().any(|x|x.ends_with(&suffix)&&x!=&name));
    if has("Web")||has("AllowFunnel"){return Shared}
    let tcp=&c["TCP"][port.to_string()];
    let public=&c["AllowFunnel"][&name];
    let web=&c["Web"][&name];
    if web.is_null()&&public.is_null()&&tcp.is_null(){return Free}
    if !tcp.is_null()&&*tcp!=json!({"HTTPS":true}){return Shared}
    if (funnel&&public!=true)||(!funnel&&!public.is_null()&&public!=false){return Shared}
    let Some(handlers)=web["Handlers"].as_object().filter(|h|h.len()==1)else{return Shared};
    let Some(handler)=handlers.get("/").filter(|row|row.as_object().is_some_and(|m|m.len()==1))else{return Shared};
    let dest=text(&handler["Proxy"]).strip_suffix('/').unwrap_or_else(||text(&handler["Proxy"]));
    let targets=|n|["localhost","127.0.0.1"].iter().any(|h|dest==format!("http://{h}:{n}"));
    if targets(if funnel{BRIDGE}else{PRIVATE}){Own}
    else if !funnel&&targets(7777){Legacy}else{Shared}
}
#[cfg(test)]
#[test]
fn reserve_dedicated_proxy_only(){
    use Route::*;
    let h="hub.example.ts.net";
    let mut c=json!({"Web":{"hub.example.ts.net:443":{"Handlers":{"/":{"Proxy":"http://127.0.0.1:7795"}}}},
        "AllowFunnel":{"hub.example.ts.net:443":true}});
    assert_eq!(inspect(&c,h,443,true),Own);
    assert_eq!(inspect(&c,h,443,false),Shared);
    assert_eq!(inspect(&c,h,8443,false),Free);
    c["Web"]["hub.example.ts.net:443"]["Handlers"]["/other"]=json!({});
    assert_eq!(inspect(&c,h,443,true),Shared);
    assert!(dns(&json!({"BackendState":"Running","Self":{"DNSName":"evil.com/a.ts.net"}})).is_err())
}
