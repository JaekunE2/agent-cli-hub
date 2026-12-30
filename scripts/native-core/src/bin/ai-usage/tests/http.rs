use super::*;
use reqwest::Method;
mod cases;
struct Server{
    root:tempfile::TempDir,client:Client,url:String,
    stop:tokio::sync::oneshot::Sender<()>,task:tokio::task::JoinHandle<()>
}
impl Server{
    async fn start(share:bool,readonly:bool)->Self{
        let root=tempfile::tempdir().unwrap();
        let dir=root.path().join("ai-usage");
        fs::create_dir_all(dir.join("public")).unwrap();
        fs::create_dir(root.path().join("hub")).unwrap();
        fs::write(dir.join("public/index.html"),"private").unwrap();
        store::save(&dir.join("accounts.json"),&json!({"autoDetect":false,"accounts":[]})).unwrap();
        store::save(&root.path().join("hub/agy-quota.json"),&json!({"groups":[{"name":"A","fiveH":12}]})).unwrap();
        let listener=tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port=listener.local_addr().unwrap().port();
        let dashboard=Dashboard::new(dir,port,share,readonly,false).unwrap();
        let (stop,rx)=tokio::sync::oneshot::channel();
        let task=tokio::spawn(async move{
            axum::serve(listener,app(dashboard)).with_graceful_shutdown(async{let _=rx.await;}).await.unwrap()
        });
        let client=Client::builder().no_proxy().build().unwrap();
        Self{root,client,url:format!("http://127.0.0.1:{port}"),stop,task}
    }
    async fn finish(self){self.stop.send(()).unwrap();self.task.await.unwrap()}
    async fn query(&self,m:Method,path:&str,b:V,code:u16)->V{
        let r=self.client.request(m,self.url.clone()+path).header("x-dashboard","1").json(&b).send().await.unwrap();
        assert_eq!(r.status().as_u16(),code);
        assert_eq!(r.headers()["cache-control"],"no-store");
        r.json().await.unwrap()
    }
}
#[tokio::test]
async fn access(){
    let s=Server::start(false,true).await;
    assert_eq!(s.client.get(&s.url).send().await.unwrap().text().await.unwrap(),"private");
    assert_eq!(s.client.get(&s.url).header("host","external.invalid").send().await.unwrap().status(),403);
    s.query(Method::GET,"/api/token",V::Null,403).await;
    s.query(Method::PUT,"/api/settings",json!({"autoDetect":true}),403).await;
    assert_eq!(s.query(Method::GET,"/api/meta",V::Null,200).await["readOnly"],true);
    s.finish().await
}
