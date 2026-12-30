use super::*;
fn definitions()->V{
    let t=json!({"type":"string"});
    let tool=|name:&str,desc:&str,properties:V,required:V|json!({"name":name,"description":desc,
        "inputSchema":{"type":"object","properties":properties,"required":required,"additionalProperties":false}});
    json!([
        tool("dot_guide","Hub 작업 지침",json!({}),json!([])),
        tool("dot_sessions","허용된 대화와 작업 세션",json!({}),json!([])),
        tool("dot_dispatch","작업 요청",json!({"target":t,"prompt":t,"kind":t,"cwd":t,"dotName":t}),json!(["target","prompt"])),
        tool("dot_read","세션 최근 출력",json!({"id":t,"lines":{"type":"integer"}}),json!(["id"])),
        tool("dot_send","허용된 세션으로 전달",json!({"id":t,"text":t,"submit":{"type":"boolean"}}),json!(["id","text"])),
        tool("dot_ask","ChatGPT Dot에 메시지 전송",json!({"message":t,"dotId":t}),json!(["message"]))
    ])
}
pub(super) fn run(h:&Hub,b:&V)->Result<V>{
    let id=&b["id"];
    let out=match text(&b["method"]){
        "initialize"=>json!({"protocolVersion":"2024-11-05","serverInfo":{"name":"hub-dots-bridge","version":"1.0.0"},
            "capabilities":{"tools":{}}}),
        "tools/list"=>json!({"tools":definitions()}),
        "tools/call"=>{
            let name=text(&b["params"]["name"]);
            let args=&b["params"]["arguments"];
            let r=match name{
                "dot_guide"=>Ok(GUIDE.into()),
                "dot_sessions"|"dot_dispatch"|"dot_read"|"dot_send"|"dot_ask"=>tools::call(h,&name[4..],args),
                _=>Err(INVALID)
            };
            let (error,msg)=match r{
                Ok(V::String(s))=>(false,s),Ok(v)=>(false,v.to_string()),Err(e)=>(true,e.1.into())
            };
            json!({"isError":error,"content":[{"type":"text","text":msg}]})
        }
        _=>return Ok(json!({"jsonrpc":"2.0","id":id,"error":{"code":-32601,"message":"Method not found"}}))
    };
    Ok(json!({"jsonrpc":"2.0","id":id,"result":out}))
}
