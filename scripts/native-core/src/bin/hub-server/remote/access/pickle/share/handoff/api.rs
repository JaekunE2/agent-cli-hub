use super::*;
pub(in crate::remote::access::pickle) fn route(h:&Hub,m:&Method,op:&str,b:&V,local:bool)->Result<V>{
    let get=*m==Method::GET;
    match op.split('/').collect::<Vec<_>>().as_slice(){
        ["handoffs"] if get=>run(h,"list",b,local),
        ["handoff",id] if get=>run(h,"get",&json!({"id":id}),local),
        ["handoff"] if *m==Method::POST=>run(h,"new",b,local),
        ["handoff",id,"cancel"] if *m==Method::POST=>run(h,"cancel",&json!({"id":id}),local),
        ["handoff","decide"] if local=>run(h,"approve",b,true),
        ["handoff","cancel"] if local=>run(h,"cancel",b,true),
        ["handoff","report"] if local=>run(h,"report",b,true),
        _=>Err(ABSENT),
    }
}
