use super::*;
const OPS:[&str;11]=["wait","tap","swipe","text","key","launch","longpress","ui","wait_ui","web","web_click"];
pub(super) fn compile(steps:&V)->Result<Vec<V>>{
    let mut all=vec![];
    add(steps,&mut all,0)?;
    Ok(all)
}
fn add(steps:&V,all:&mut Vec<V>,depth:usize)->Result<()>{
    let items=rows(steps);
    if depth>3||items.is_empty()||items.len()>80{return Err(INVALID)}
    for x in items{
        if !x.is_object()||x.get("force").is_some()||x["optional"]==true||all.len()>=80{return Err(DENY)}
        if x["op"]=="repeat"||x.get("repeat").is_some(){
            let count=x.get("repeat").unwrap_or(&x["times"]).as_u64().filter(|n|(1..=16).contains(n)).ok_or(INVALID)?;
            if x.get("until").is_some(){return Err(INVALID)}
            for _ in 0..count{add(&x["steps"],all,depth+1)?}
            continue
        }
        let mut ops=OPS.into_iter().filter(|s|x["op"]==*s||x["op"].is_null()&&x.get(*s).is_some());
        let op=ops.next().ok_or(DENY)?;
        if ops.next().is_some(){return Err(INVALID)}
        let val=if x["op"]==op{x}else{&x[op]};
        let args=match op{
            "wait"=>json!({"ms":val.as_u64().or_else(||val["ms"].as_u64()).filter(|n|*n<=30000).ok_or(INVALID)?}),
            "launch" if val.is_string()=>json!({"pkg":val}),
            "key" if val.is_string()=>json!({"key":val}),
            "swipe" if val.is_string()=>json!({"dir":val}),
            "tap"|"text"|"longpress"|"wait_ui" if val.is_string()=>json!({"text":val}),
            "ui"|"web"=>json!({}),
            _ if val.is_object()=>val.clone(),
            _=>return Err(INVALID)
        };
        if args.get("force").is_some()||guard::secret_text(&args.to_string()){return Err(DENY)}
        all.push(json!({"op":op,"args":args}));
    }
    Ok(())
}
