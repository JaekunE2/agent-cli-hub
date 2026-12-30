use super::*;
type Params=HashMap<String,String>;
pub(in crate::remote::access::pickle) fn route(h:&Hub,m:&Method,op:&str,b:&V,q:&Params)->Result<Response>{
    let parts=op.split('/').collect::<Vec<_>>();
    let get=*m==Method::GET;
    let out=match parts.as_slice(){
        ["sessions"] if get=>run(h,"list_sessions",b)?,
        ["sessions","new"] if *m==Method::POST=>run(h,"open_session",b)?,
        ["s",id] if get=>{
            let params=json!({"term":id,"screen":q.get("screen").is_some_and(|s|s=="1"),
                "n":q.get("n").and_then(|s|s.parse::<usize>().ok())});
            run(h,"read_session",&params)?
        }
        ["s",id,action] if *m==Method::POST&&matches!(*action,"stop"|"send"|"close")=>{
            run(h,&format!("{action}_session"),&json!({"term":id,"text":b["text"]}))?
        }
        _=>return Err(ABSENT),
    };
    Ok(respond(Ok(out)))
}
