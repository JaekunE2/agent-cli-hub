use super::*;
pub(in crate::remote::access::pickle) fn html(content:String)->Response{
    let page=format!(r#"<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>피클 작업 요청함</title>
<style>body{{font:1rem/1.55 system-ui;color-scheme:light dark;max-width:48rem;margin:auto;padding:1rem;overflow-wrap:anywhere}}
input,textarea,button{{font:inherit;box-sizing:border-box;width:100%;padding:.75rem;margin:.5rem 0}}
article{{padding:1rem 0;border-bottom:1px solid currentColor}}p{{white-space:pre-wrap}}</style>
<main>{content}</main></html>"#);
    ([("content-type","text/html; charset=utf-8"),("cache-control","private,no-store"),("referrer-policy","same-origin"),
        ("content-security-policy","default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'")],page).into_response()
}
pub(in crate::remote::access::pickle) fn esc(v:&V)->String{
    text(v).replace('&',"&amp;").replace('<',"&lt;").replace('>',"&gt;").replace('"',"&quot;").replace('\'',"&#39;")
}
pub(super) fn inbox(base:&str,tasks:&[V])->Response{
    let mut s=String::from("<h1>작업 요청함</h1>");
    for v in tasks.iter().rev(){
        let id=esc(&v["id"]);
        s.push_str(&format!(r#"<article><a href="{base}/t/{id}">{id} · {}</a> · {}</article>"#,esc(&v["title"]),esc(&v["status"])))
    }
    if tasks.is_empty(){s.push_str("<p>대기 중인 요청이 없습니다.</p>")}
    s.push_str(&format!(r#"<form method="post" action="{base}/new"><label>새 요청<textarea name="text" required></textarea></label><button>등록</button></form>"#));
    html(s)
}
pub(super) fn thread(base:&str,t:&V)->Response{
    let mut s=format!(r#"<a href="{base}/">요청 목록</a><h1>{}</h1><p>{}</p>"#,esc(&t["title"]),esc(&t["text"]));
    for m in rows(&t["messages"]){
        s.push_str(&format!("<article>{} · {}<p>{}</p></article>",esc(&m["from"]),esc(&m["status"]),esc(&m["text"])))
    }
    if t["status"]!="dropped"{s.push_str(&format!(r#"<form action="{base}/t/{}/reply" method="post"><label>답장<textarea name="text" required></textarea></label><button>보내기</button></form>"#,esc(&t["id"])))}
    html(s)
}
