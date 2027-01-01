use tauri::{Manager, WebviewUrl, WebviewWindow as Window, WebviewWindowBuilder, PhysicalPosition, PhysicalSize};

pub fn open(app: &tauri::AppHandle, id: &str) -> Result<(), String> {
    if id.len()>36 || !id.bytes().all(|c| c.is_ascii_alphanumeric() || c==b'-') {return Err("Invalid note".into())}
    let label=format!("mini-{id}");
    if let Some(w)=app.get_webview_window(&label) {
        w.eval("if(document.body?.classList.contains('folded'))document.getElementById('capsule')?.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown'}))").map_err(err)?;
        if cfg!(test){return Ok(())}
        w.show().map_err(err)?;
        w.unminimize().map_err(err)?;
        return w.set_focus().map_err(err)
    }
    let mut url=crate::hub::base_url()?;
    url.set_path("/mini.html");
    url.set_fragment(Some(id));
    // WebView2 windows sharing one profile must use identical browser arguments.
    let builder=WebviewWindowBuilder::new(app,label,WebviewUrl::External(url));
    #[cfg(windows)]
    let builder=match app.config().app.windows.iter().find(|w|w.label=="main")
        .and_then(|w|w.additional_browser_args.as_deref()){
        Some(args)=>builder.additional_browser_args(args),
        None=>builder,
    };
    let w=builder
        .title("미니 허브").decorations(false).skip_taskbar(true)
        .inner_size(360.,510.).min_inner_size(130.,40.).always_on_top(true)
        .visible(!cfg!(test)).focused(!cfg!(test)).resizable(true).build().map_err(err)?;
    let handle=app.clone();
    let label=w.label().to_owned();
    w.on_window_event(move |event| {
        if let tauri::WindowEvent::Moved(p)=event {
            if let Some(view)=handle.get_webview_window(&label) {
                let _=view.eval(format!("window.miniMoved?.({},{})",p.x,p.y));
            }
        }
    });
    if cfg!(test){return Ok(())}
    w.set_focus().map_err(err)
}
fn err(e:tauri::Error)->String{e.to_string()}

pub fn layout(w:&Window, spec:&str)->Result<(),String>{
    let parts:Vec<_>=spec.split(',').collect();
    let [mode,pin,width,height,left,top]=parts.as_slice() else{return Err("Invalid layout".into())};
    let pos=w.outer_position().map_err(err)?;
    let x=left.parse::<i32>().unwrap_or(pos.x);
    let y=top.parse::<i32>().unwrap_or(pos.y);
    let m=w.available_monitors().map_err(err)?.into_iter().find(|m|{
        let a=m.work_area();
        x>=a.position.x && y>=a.position.y && x<a.position.x+a.size.width as i32 && y<a.position.y+a.size.height as i32
    }).or(w.current_monitor().map_err(err)?).or(w.primary_monitor().map_err(err)?).ok_or("No monitor")?;
    let a=m.work_area();
    let small=*mode=="fold";
    let alert=*mode=="alert";
    let px=|n:f64| (n*m.scale_factor()).round() as u32;
    let width=px(if small{158.}else if alert{340.}else{width.parse::<u32>().unwrap_or(360).clamp(300,900) as f64}).min(a.size.width);
    let height=px(if small{46.}else if alert{156.}else{height.parse::<u32>().unwrap_or(510).clamp(330,1200) as f64}).min(a.size.height);
    let max_x=a.position.x+(a.size.width-width) as i32;
    let left=if small || alert || *mode=="peek" {if x-a.position.x < (a.size.width/2) as i32 {a.position.x}else{max_x}}else{x.clamp(a.position.x,max_x)};
    let top=y.clamp(a.position.y,a.position.y+(a.size.height-height) as i32);
    w.set_always_on_top(*pin=="1").map_err(err)?;
    w.set_resizable(!small && !alert).map_err(err)?;
    w.set_size(PhysicalSize::new(width,height)).map_err(err)?;
    w.set_position(PhysicalPosition::new(left,top)).map_err(err)
}
