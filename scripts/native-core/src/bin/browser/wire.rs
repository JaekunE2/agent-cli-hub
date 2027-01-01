use super::*;
const ERROR_KINDS:[&str;6]=["TypeError","ReferenceError","RangeError","SyntaxError","URIError","EvalError"];
fn is_source_filename(name:&str)->bool{
    if !(1..=90).contains(&name.len())||!name.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'_'|b'.'|b'-')){return false}
    let lower=name.to_ascii_lowercase();
    let Some((stem,ext))=lower.rsplit_once('.') else{return false};
    !stem.is_empty()&&matches!(ext,"html"|"htm"|"js"|"mjs"|"css")
}
pub(super) fn format_source(url:&str,origin:&str,line:i64,column:i64)->String{
    if origin.is_empty()||line<1{return String::new()}
    let Some(rest)=url.strip_prefix(origin) else{return String::new()};
    if !rest.is_empty()&&!rest.starts_with(['/','?','#']){return String::new()}
    let path=rest.split(['?','#']).next().unwrap_or("");
    let name=path.rsplit('/').next().unwrap_or("");
    let label=if is_source_filename(name){name}else{"페이지"};
    if column>0{format!(" · {label}:{line}:{column}")}else{format!(" · {label}:{line}")}
}
fn frame_source(v:&V,origin:&str)->String{
    let Some(url)=v["url"].as_str() else{return String::new()};
    let Some(line)=v["lineNumber"].as_i64().and_then(|n|n.checked_add(1)) else{return String::new()};
    let col=v["columnNumber"].as_i64().and_then(|n|n.checked_add(1)).unwrap_or(0);
    format_source(url,origin,line,col)
}
fn format_exception(params:&V,origin:&str)->String{
    let d=&params["exceptionDetails"];
    let ex=&d["exception"];
    let raw=ex["className"].as_str().filter(|s|!s.is_empty()).or_else(||{
        ex["description"].as_str().and_then(|s|s.split(|c:char|c.is_ascii_whitespace()||c==':').find(|t|!t.is_empty()))
    });
    let kind=raw.and_then(|r|ERROR_KINDS.iter().copied().find(|k|*k==r)).unwrap_or("Error");
    let mut loc=d["stackTrace"]["callFrames"].get(0).map(|f|frame_source(f,origin)).unwrap_or_default();
    if loc.is_empty(){loc=frame_source(d,origin)}
    format!("스크립트 오류 · {kind}{loc}")
}
fn format_console_error(params:&V,origin:&str)->String{
    let loc=params["stackTrace"]["callFrames"].get(0).map(|f|frame_source(f,origin)).unwrap_or_default();
    format!("콘솔 오류{loc}")
}
fn is_node_error_header(s:&str)->bool{
    let mut parts=s.split(':');
    let Some(name)=parts.next() else{return false};
    if name!="Error"&&!ERROR_KINDS.contains(&name){return false}
    match (parts.next(),parts.next(),parts.next()){
        (None,None,None)=>true,
        (Some(line),Some(col),None)=>{
            !line.is_empty()&&line.bytes().all(|c|c.is_ascii_digit())&&
            !col.is_empty()&&col.bytes().all(|c|c.is_ascii_digit())
        }
        _=>false
    }
}
fn format_node_error(fault:&str)->String{
    match fault.split_once(':'){
        Some((name,loc))=>format!("Node 오류 · {name} · {loc}"),
        None=>format!("Node 오류 · {fault}")
    }
}
pub(super) fn resource_type_label(raw:Option<&str>)->&'static str{
    match raw{
        Some("Document")=>"document",
        Some("Stylesheet")=>"stylesheet",
        Some("Image")=>"image",
        Some("Media")=>"media",
        Some("Font")=>"font",
        Some("Script")=>"script",
        Some("XHR")=>"xhr",
        Some("Fetch")=>"fetch",
        Some("WebSocket")=>"websocket",
        _=>"other",
    }
}
pub(super) fn endpoint(path:&Path)->Option<(u16,String)>{
    let raw=fs::read_to_string(path).ok()?;
    let mut lines=raw.lines();
    let port=lines.next()?.parse::<u16>().ok()?;
    let id=lines.next()?.strip_prefix("/devtools/browser/")?;
    if port==0||id.len()!=36||!id.bytes().all(|c|c==b'-'||c.is_ascii_hexdigit()){return None}
    Some((port,format!("ws://127.0.0.1:{port}/devtools/browser/{id}")))
}
pub(super) async fn connect(uri:String)->Option<WebSocket>{
    Some(timeout(Duration::from_secs(2),connect_async(uri)).await.ok()?.ok()?.0)
}
impl Browser{
    pub(super) async fn send(&mut self,tab:bool,name:&str,p:V)->Result<u64>{
        self.seq+=1;
        let mut cmd=json!({"id":self.seq,"method":name,"params":p});
        if tab{cmd["sessionId"]=json!(self.session)}
        self.socket.send(Message::Text(cmd.to_string().into())).await.map_err(|_|ERROR)?;
        Ok(self.seq)
    }
    pub(super) async fn call(&mut self,tab:bool,name:&str,p:V)->Result<V>{
        timeout(Duration::from_secs(12),async{
            let target=self.send(tab,name,p).await?;
            loop{
                let msg=self.socket.next().await.ok_or(ERROR)?.map_err(|_|ERROR)?;
                let Message::Text(raw)=msg else{continue};
                let mut r:V=serde_json::from_str(&raw).map_err(|_|ERROR)?;
                if r["id"]==target{
                    return if r["error"].is_null(){Ok(r["result"].take())}else{Err("브라우저에서 이 단계를 처리할 수 없습니다.")}
                }
                match r["method"].as_str().unwrap_or(""){
                    "Fetch.requestPaused"=>{
                        let p=&r["params"];
                        if self.assets.is_some(){self.deliver(p).await?;continue}
                        if let Some(secret)=self.secret.clone(){
                            let url=p["request"]["url"].as_str().unwrap_or("");
                            let same_origin=url.strip_prefix(&self.origin).is_some_and(|s|s.is_empty()||s.starts_with(['/','?','#']));
                            if same_origin{
                                self.activity+=1;
                                let mut headers=vec![];
                                if let Some(map)=p["request"]["headers"].as_object(){
                                    for (k,v) in map{
                                        if k.eq_ignore_ascii_case("x-preview"){continue}
                                        if let Some(s)=v.as_str(){headers.push(json!({"name":k,"value":s}));}
                                    }
                                }
                                headers.push(json!({"name":"x-preview","value":secret}));
                                self.send(true,"Fetch.continueRequest",json!({"requestId":p["requestId"],"headers":headers})).await?;
                            }else{
                                self.note("외부 요청 차단");
                                self.send(true,"Fetch.failRequest",json!({"requestId":p["requestId"],"errorReason":"BlockedByClient"})).await?;
                            }
                            continue;
                        }
                        let ok=p["request"]["url"].as_str().is_some_and(|u|self.allowed(u))&&p["request"]["method"]=="GET";
                        let cmd=if ok{"Fetch.continueRequest"}else{"Fetch.failRequest"};
                        let mut b=json!({"requestId":p["requestId"]});
                        if !ok{b["errorReason"]=json!("BlockedByClient")}
                        self.send(true,cmd,b).await?;
                    }
                    "Page.screencastFrame"=>{
                        let p=&r["params"];
                        if let (Some(q),Some(data))=(&self.capture,p["data"].as_str().filter(|s|s.len()<=4_000_000)){
                            let _=q.try_send(data.to_owned());
                        }
                        self.send(true,"Page.screencastFrameAck",json!({"sessionId":p["sessionId"]})).await?;
                    }
                    "Runtime.exceptionThrown"=>{
                        self.page_errors+=1;
                        let msg=format_exception(&r["params"],&self.origin);
                        self.note(&msg);
                    }
                    "Log.entryAdded" if r["params"]["entry"]["source"]=="security"=>self.note("외부 요청 또는 비허용 동작 차단"),
                    "Runtime.consoleAPICalled" if r["params"]["type"]=="error"=>{
                        self.console_errors+=1;
                        let msg=format_console_error(&r["params"],&self.origin);
                        self.note(&msg);
                    }
                    "Network.responseReceived" if self.secret.is_some()=>{
                        let p=&r["params"];
                        let resp=&p["response"];
                        let status=resp["status"].as_u64().unwrap_or(0);
                        if status==500{
                            if let Some(fault)=resp["headers"].as_object().and_then(|m|{
                                m.iter().find(|(k,_)|k.eq_ignore_ascii_case("x-hub-preview-error")).and_then(|(_,v)|v.as_str())
                            }).filter(|s|is_node_error_header(s)){
                                let msg=format_node_error(fault);
                                self.note(&msg);
                            }
                        }
                        if status>=400{
                            let url=resp["url"].as_str().unwrap_or("");
                            let rtype=resource_type_label(p["type"].as_str());
                            let loc=format_source(url,&self.origin,1,0);
                            let loc=loc.strip_suffix(":1").unwrap_or(&loc);
                            let msg=format!("HTTP {status} · {rtype}{loc}");
                            self.note(&msg);
                        }
                    }
                    "Network.loadingFailed" if (self.assets.is_some()||self.secret.is_some())&&r["params"]["canceled"]!=true&&r["params"]["blockedReason"].is_null()=>{
                        let msg=format!("요청 실패 · {}",resource_type_label(r["params"]["type"].as_str()));
                        self.note(&msg);
                    }
                    "Page.javascriptDialogOpening"=>{self.send(true,"Page.handleJavaScriptDialog",json!({"accept":false})).await?;}
                    "Browser.downloadWillBegin"|"Browser.downloadProgress" if self.downloads.len()<256=>self.downloads.push(r["params"].take()),
                    _=>{}
                }
            }
        }).await.map_err(|_|TIME)?
    }
    pub(crate) async fn tab(&mut self,method:&str,p:V)->Result<V>{self.call(true,method,p).await}
    fn allowed(&self,url:&str)->bool{
        url.strip_prefix(&self.origin).is_some_and(|s|s.starts_with('/'))||url.starts_with("data:")||
        url.strip_prefix("blob:").and_then(|s|s.strip_prefix(&self.origin)).is_some_and(|s|s.starts_with('/'))
    }
}
#[cfg(test)]
mod tests{
    use super::*;
    const ORIGIN:&str="https://preview.invalid";
    #[test]
    fn format_source_variants(){
        assert_eq!(format_source("https://preview.invalid/assets/app.js",ORIGIN,12,4)," · app.js:12:4");
        assert_eq!(format_source("https://preview.invalid/index.html?v=1#top",ORIGIN,3,0)," · index.html:3");
        assert_eq!(format_source("https://preview.invalid/styles/main.CSS",ORIGIN,7,2)," · main.CSS:7:2");
        assert_eq!(format_source("https://preview.invalid/mod.mjs",ORIGIN,1,0)," · mod.mjs:1");
        assert_eq!(format_source("https://preview.invalid/page.htm",ORIGIN,2,1)," · page.htm:2:1");
        assert_eq!(format_source("https://preview.invalid/api/data",ORIGIN,5,2)," · 페이지:5:2");
        assert_eq!(format_source("https://preview.invalid",ORIGIN,1,0)," · 페이지:1");
        assert_eq!(format_source("https://preview.invalid/a b.js",ORIGIN,1,0)," · 페이지:1");
        assert_eq!(format_source(&format!("{ORIGIN}/{}.js","a".repeat(88)),ORIGIN,1,0)," · 페이지:1");
        assert_eq!(format_source("https://evil.example/app.js",ORIGIN,1,1),"");
        assert_eq!(format_source("https://preview.invalid.evil/app.js",ORIGIN,1,1),"");
        assert_eq!(format_source("https://preview.invalid/app.js",ORIGIN,0,1),"");
        assert_eq!(format_source("https://preview.invalid/app.js","",1,1),"");
    }
    #[test]
    fn format_exception_sanitizes(){
        let p=json!({"exceptionDetails":{
            "exception":{"className":"TypeError","description":"TypeError: secret token leaked\n  at https://evil.example/x.js:1:1"},
            "stackTrace":{"callFrames":[{"url":"https://preview.invalid/js/app.js?t=9","lineNumber":4,"columnNumber":9}]},
            "url":"https://preview.invalid/index.html","lineNumber":1,"columnNumber":0
        }});
        assert_eq!(format_exception(&p,ORIGIN),"스크립트 오류 · TypeError · app.js:5:10");

        let fallback=json!({"exceptionDetails":{
            "exception":{"className":"CustomSecretError","description":"CustomSecretError: private text"},
            "url":"https://preview.invalid/index.html","lineNumber":0,"columnNumber":2
        }});
        assert_eq!(format_exception(&fallback,ORIGIN),"스크립트 오류 · Error · index.html:1:3");

        let desc_kind=json!({"exceptionDetails":{
            "exception":{"description":"ReferenceError: secretValue is not defined"},
            "url":"https://evil.example/secret.js","lineNumber":9,"columnNumber":3
        }});
        assert_eq!(format_exception(&desc_kind,ORIGIN),"스크립트 오류 · ReferenceError");
    }
    #[test]
    fn format_console_error_variants(){
        let with_frame=json!({"stackTrace":{"callFrames":[
            {"url":"https://preview.invalid/ui.js","lineNumber":10,"columnNumber":0}
        ]}});
        assert_eq!(format_console_error(&with_frame,ORIGIN),"콘솔 오류 · ui.js:11:1");
        let without_frame=json!({"args":[{"value":"secret page text"}]});
        assert_eq!(format_console_error(&without_frame,ORIGIN),"콘솔 오류");
    }
    #[test]
    fn resource_type_labels(){
        assert_eq!(resource_type_label(Some("Document")),"document");
        assert_eq!(resource_type_label(Some("Stylesheet")),"stylesheet");
        assert_eq!(resource_type_label(Some("Image")),"image");
        assert_eq!(resource_type_label(Some("Media")),"media");
        assert_eq!(resource_type_label(Some("Font")),"font");
        assert_eq!(resource_type_label(Some("Script")),"script");
        assert_eq!(resource_type_label(Some("XHR")),"xhr");
        assert_eq!(resource_type_label(Some("Fetch")),"fetch");
        assert_eq!(resource_type_label(Some("WebSocket")),"websocket");
        assert_eq!(resource_type_label(Some("Other")),"other");
        assert_eq!(resource_type_label(None),"other");
    }
}
