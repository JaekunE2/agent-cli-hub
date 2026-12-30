use super::*;
use super::super::public::page::{html,esc};
pub(in crate::remote::access::pickle) fn serve(path:&str,m:&Method,x:&HeaderMap,b:&V)->Result<Response>{
    if path=="assistant/bird/status"&&matches!(*m,Method::GET|Method::HEAD){
        return storage::open("bird",|a|{
            let state=if a.pending(){"새 요청 있음"}else{"대기 중인 요청 없음"};
            Ok(html(format!("<h1>{state}</h1>")))
        })
    }
    let parts=path.split('/').collect::<Vec<_>>();
    let ["assistant",name,key,end]=parts.as_slice()else{return Err(ABSENT)};
    storage::open(name,|a|{
        if !eq(key,&a.key){return Err(ABSENT)}
        let form=header(x,"content-type").starts_with("application/x-www-form-urlencoded");
        if a.bird&&matches!(*end,"mcp"|"inbox")&&(form||*m!=Method::POST){
            let mut content=String::from("<h1>AI Relay · 버드 작업함</h1>");
            if m==Method::GET{
                let current=a.read();
                if current.is_null(){content.push_str("<p>대기 중인 요청이 없습니다.</p>")}
                else{content.push_str(&format!(r#"<p>{}</p><form method="post">
<input type="hidden" name="id" value="{}"><label>답변<textarea name="text" maxlength="6000" required rows="8"></textarea></label>
<button>승인받은 답변 전송</button></form>"#,esc(&current["text"]),esc(&current["id"])))}
            }else if m==Method::POST{
                a.answer(b)?;
                content.push_str("<p>답변을 전송했습니다.</p>")
            }
            return Ok(html(content))
        }
        if *end!="mcp"||*m!=Method::POST||x.contains_key("origin")||!header(x,"content-type").starts_with("application/json"){
            return Err(DENY)
        }
        let out=protocol::call(a,b);
        if out.is_null(){Ok(Code::ACCEPTED.into_response())}else{Ok(respond(Ok(out)))}
    })
}
