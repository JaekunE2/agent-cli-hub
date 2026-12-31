use super::*;

pub(super) fn check(port:u16,relay:bool)->V{
    static CHECK:std::sync::Mutex<()>=std::sync::Mutex::new(());
    let Ok(_guard)=CHECK.try_lock()else{return json!({"busy":true})};
    let filee=match exe(){
        Err(_)=>"missing",
        Ok(path)=>match engine::invoke(&path,&["formats","png"]){
            Ok(data) if !rows(&data["targets"]).is_empty()=>"ok",
            _=>"failed",
        }
    };
    let jelly=if relay{"local"}else if !root().is_ok_and(|p|installed(&p.join("jelly/out/hub-tools/index.html"))){
        "missing"
    }else if origin(port).is_ok_and(|base|probe(&base)){"ok"}else{"failed"};
    let organize=docs::run("json-min",&["test.json".into()],vec![b"{ }".to_vec()],"")
        .is_ok_and(|(_,result)|result==b"{}");
    json!({"filee":filee,"jelly":jelly,"organize":organize})
}

fn probe(base:&str)->bool{
    let Ok(client)=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(3)).build() else{return false};
    tokio::runtime::Handle::current().block_on(async{
        client.get(format!("{base}/hub-tools/")).send().await.is_ok_and(|r|{
            r.status().is_success() && r.headers().get("content-type")
                .and_then(|h|h.to_str().ok()).is_some_and(|s|s.starts_with("text/html"))
        })
    })
}
