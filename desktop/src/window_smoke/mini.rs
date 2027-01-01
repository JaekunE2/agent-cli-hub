use super::*;
use std::{io::{Read,Write},net::TcpListener};

#[test]
#[ignore="isolated WebView2 desktop test"]
fn mini_window(){
    let socket=TcpListener::bind("127.0.0.1:0").unwrap();
    let port=socket.local_addr().unwrap().port();
    env::set_var("CCD_PORT",port.to_string());
    std::thread::spawn(move||for mut client in socket.incoming().flatten(){
        let mut req=[0;4096];
        let _=client.read(&mut req);
        let name=std::str::from_utf8(&req).unwrap_or("").split_whitespace().nth(1).unwrap_or("");
        let (mime,body)=match name{
            "/"=>("text/html","<!doctype html><body>mini fixture</body>"),
            "/mini.html"=>("text/html",include_str!("../../../hub/public/mini.html")),
            "/mini.js"=>("text/javascript",include_str!("../../../hub/public/mini.js")),
            "/mini-window.js"=>("text/javascript",include_str!("../../../hub/public/mini-window.js")),
            "/mini.css"=>("text/css",include_str!("../../../hub/public/mini.css")),
            _=>("text/css","")
        };
        let _=write!(client,"HTTP/1.1 200 OK\r\nContent-Type: {mime}; charset=utf-8\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}",body.len());
    });
    let mut ctx=tauri::generate_context!();
    let main=&mut ctx.config_mut().app.windows[0];
    main.visible=false;
    main.focus=false;
    main.url=tauri::WebviewUrl::External(hub::base_url().unwrap());
    main.additional_browser_args=Some("--disable-gpu --disable-background-networking".into());
    ctx.config_mut().identifier=format!("test.hub.mini{port}");
    let app=tauri::Builder::default().any_thread()
        .invoke_handler(tauri::generate_handler![bridge::window_action])
        .setup(move|app|{
            bridge::grant(app,port)?;
            let handle=app.handle().clone();
            std::thread::spawn(move||{
                let run=||->Result<(),String>{
                    let main=handle.get_webview_window("main").ok_or("no main")?;
                    driver::wait(&main,"document.body?.textContent.includes('mini fixture')","main loaded")?;
                    crate::mini::open(&handle,"home")?;
                    let w=handle.get_webview_window("mini-home").ok_or("no mini window")?;
                    driver::wait(&w,"document.body?.classList.contains('desktop') && document.querySelector('#list').value","loaded")?;
                    w.eval("document.querySelector('#fold').click()").unwrap();
                    driver::wait(&w,"innerWidth < 200 && innerHeight < 80","fold")?;
                    w.eval("receive({data:{sessions:[{id:'qa',stamp:'1',title:'test'}],notice:{kind:'done',id:'qa',stamp:'1'}}})").unwrap();
                    driver::wait(&w,"innerWidth >= 300 && innerHeight < 200 && document.body.classList.contains('alerting') && !document.getElementById('notice').hidden","alert")?;
                    driver::wait(&w,"innerWidth < 200 && innerHeight < 80 && document.getElementById('notice').hidden","automatic refold")?;
                    w.eval("document.querySelector('#capsule').dispatchEvent(new PointerEvent('pointerenter'))").unwrap();
                    driver::wait(&w,"innerWidth >= 300 && innerHeight >= 330","expand")?;
                    w.eval("document.querySelector('#fold').click()").unwrap();
                    driver::wait(&w,"innerWidth < 200","fold again")?;
                    crate::mini::open(&handle,"home")?;
                    driver::wait(&w,"innerWidth >= 300","reopen existing window")
                };
                let result=run();
                if let Err(e)=&result{eprintln!("{e}")}
                handle.exit(i32::from(result.is_err()));
            });
            Ok(())
        }).build(ctx).unwrap();
    assert_eq!(app.run_return(|_,_|{}),0);
}
