use super::*;
pub fn read(host:&Host,t:&Term,b:&V)->Reply{
    if b.get("inputId").is_some(){
        let id=match key(b){Ok(id)=>id,Err(e)=>return e};
        return match t.recent.lookup(id,None){
            "OK"=>receipt(id,true),
            code=>conflict(code)
        }
    }
    let prefix=format!("{}-{}-{}:",host.started,t.generation,t.started);
    let end=t.buf.end;
    let offset=b["cursor"].as_str().and_then(|v|v.strip_prefix(&prefix))
        .and_then(|v|v.parse::<u64>().ok()).filter(|n|*n<=end&&end-n<=400000);
    let limit=offset.map_or(400000,|n|(end-n) as usize);
    let data=t.buf.last(limit);
    let reset=offset.is_none()||data.encode_utf16().count()!=limit;
    let data=if reset&&limit!=400000{t.buf.last(400000)}else{data};
    (200,json!({"ok":true,"cursor":format!("{prefix}{end}"),"data":data,
        "sizes":t.buf.sizes(&data),"reset":reset,"cols":t.cols,"rows":t.rows,"exited":t.exited}))
}
