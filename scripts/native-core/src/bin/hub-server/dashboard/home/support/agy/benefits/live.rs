use super::*;

struct Sample{at:i64,key:String,view:V,rows:V}
static SAMPLE:Mutex<Option<Sample>>=Mutex::new(None);
static PENDING:Mutex<bool>=Mutex::new(false);

fn fetch(tools:V,email:String,view:V){
    let mut rows=json!({});
    if tools["gflow"]==true{
        let profile=text(&view["gflowProfile"]);
        let id=if profile.is_empty(){&email}else{profile};
        let exe=actions::find_python_script_exe("gflow");
        if let Some(v)=probe::capture(Path::new(&exe),json!(["credits","list","--json"]),None)
            .and_then(|raw|balance::flow(&raw,id)){rows["flow"]=v}
    }
    if tools["colab"]==true&&view["adcConfigured"]==true{
        let data=policy::load(CONFIG);
        let cfg=data.as_ref().map(|v|&v[&email]);
        if let Some(path)=config::adc(&email,cfg.unwrap_or(&V::Null)){
            if let Some(v)=probe::run("colab",Some(&path)).and_then(|raw|balance::colab(&raw)){rows["colab"]=v}
        }
    }
    if let Ok(mut slot)=SAMPLE.lock(){
        *slot=Some(Sample{at:crate::usage::millis(),key:email,view,rows});
    }
}
pub(super) fn attach(out:&mut V,key:String,force:bool){
    let tools=&out["cli"];
    let view=out["accounts"][&key]["config"].clone();
    if !view.is_object()||tools["gflow"]!=true&&!(tools["colab"]==true&&view["adcConfigured"]==true){return}
    if force{
        if let Ok(mut lock)=PENDING.lock(){
            if !*lock{
                let (tx,rx)=std::sync::mpsc::channel();
                let (t,email,v)=(tools.clone(),key.clone(),view.clone());
                *lock=true;
                if std::thread::Builder::new().name("agy-credits".into()).spawn(move||{
                    let _=std::panic::catch_unwind(||fetch(t,email,v));
                    if let Ok(mut p)=PENDING.lock(){*p=false}
                    let _=tx.send(());
                }).is_err(){*lock=false;return}
                drop(lock);
                let _=rx.recv_timeout(Duration::from_secs(16));
            }
        }
    }
    out["refreshing"]=json!(PENDING.lock().is_ok_and(|p|*p));
    let Ok(slot)=SAMPLE.lock()else{return};
    let Some(s)=slot.as_ref().filter(|s|s.key==key&&s.view==view)else{return};
    if crate::usage::millis().saturating_sub(s.at)>=120000{return}
    out["stale"]=json!(!s.rows["flow"].is_object()&&!s.rows["colab"].is_object());
    out["fetchedAt"]=json!(s.at);
    for k in ["colab","flow"]{if s.rows[k].is_object(){out["accounts"][&key][k]=s.rows[k].clone()}}
}
