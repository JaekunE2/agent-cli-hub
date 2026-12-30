use super::*;
pub(super) fn picker(base:&str,id:&str)->Result<Response>{
    let all=config::public()?;
    if all.is_empty(){return Err(ABSENT)}
    let mut body=String::from("<h1>승인된 Android 기기</h1>");
    for d in all{
        let label=public::page::esc(&V::String(d.label));
        let url=format!("{base}/android/{}",d.id);
        if !id.is_empty()&&id==d.id{
            return Ok(public::page::html(format!(r#"<a href="{base}/android/">기기 목록</a><h1>{label}</h1>
<p><a href="{url}/api/screen.jpg?w=540">화면 확인</a></p>
<p><a href="{url}/api/ui?compact=1">표시된 항목</a></p>
<form method="post" action="{url}/api/tap"><label>항목 번호<input type="number" min="0" name="i" required></label><button>선택</button></form>
<form method="post" action="{url}/api/key"><button name="key" value="back">뒤로</button><button name="key" value="home">홈</button></form>"#)))
        }
        body.push_str(&format!(r#"<article><a href="{url}/">{label}</a></article>"#));
    }
    if id.is_empty(){Ok(public::page::html(body))}else{Err(ABSENT)}
}
pub(super) async fn show(c:&Bridge,op:&str,q:&Params)->Result<Response>{
    let v=match op{
        "screen.jpg"|"screen.png"=>{
            let b=c.snapshot(op,q).await?;
            let mime=if op=="screen.jpg"{"image/jpeg"}else{"image/png"};
            return Ok(([( "content-type",mime),("cache-control","no-store"),("referrer-policy","no-referrer"),
                ("x-content-type-options","nosniff")],b).into_response())
        }
        "ui"=>return ui::view(c.ui().await?,q),
        _=>c.status(op).await?
    };
    Ok(respond(Ok(v)))
}
mod ui;
