use super::*;
mod http;
#[cfg(test)]pub(super) use http::serve as test_serve;
mod login;
mod socket;
#[derive(PartialEq,Eq,Clone,Copy)]
pub(super) enum Mode{Quick,Private,Tail,Bridge}
pub(super) struct Gate{
    pub h:Hub,pub mode:Mode,pub stop:watch::Sender<bool>,rotate:watch::Sender<()>,
    pub auth:Mutex<login::Login>,pub marker:String,
}
impl Gate{
    pub(super) fn new(h:Hub,mode:Mode,origin:String)->Result<Arc<Self>>{
        let auth=Mutex::new(login::Login::new(mode,origin)?);
        Ok(Arc::new(Self{h,mode,stop:watch::channel(false).0,rotate:watch::channel(()).0,marker:secret()?,auth}))
    }
    pub(super) fn change_origin(&self,origin:String)->Result<()>{
        *self.auth.lock().unwrap()=login::Login::new(self.mode,origin)?;
        self.rotate.send_replace(());
        Ok(())
    }
    pub(super) fn shutdown(&self){
        self.stop.send_replace(true);
        self.auth.lock().unwrap().clear();
    }
    pub(super) fn stopped(&self)->bool{*self.stop.borrow()||*self.h.stop.borrow()}
    pub(super) fn serve(self:&Arc<Self>,listener:TcpListener){
        let mut stop=self.stop.subscribe();
        let mut hub=self.h.stop.subscribe();
        let mut app=Router::new();
        for route in ["/ws/term","/ws/events","/ws/hooks","/ws/tool-activity"]{
            app=app.route(route,get(socket::upgrade));
        }
        if self.mode==Mode::Bridge{
            app=app.route("/pickle/upload",post(http::upload)).route("/pickle/{key}/upload",post(http::upload));
        }
        let router=app.fallback(http::serve).with_state(self.clone());
        let g=self.clone();
        tokio::spawn(async move{
            if g.stopped(){return}
            let _=axum::serve(listener,router).with_graceful_shutdown(async move{
                tokio::select!{_=stop.changed()=>{},_=hub.changed()=>{}}
            }).await;
            g.shutdown();
        });
    }
    fn valid(&self,h:&HeaderMap,uri:&Uri,write:bool)->bool{
        if self.stopped()||uri.scheme().is_some()||uri.authority().is_some(){return false}
        let p=uri.path().to_ascii_lowercase();
        if !p.starts_with('/')||p.starts_with("//")||p.contains(['\\','#'])||
            p.split('/').any(|s|matches!(s,".."|"."))||["%5c","%2f","%2e"].iter().any(|s|p.contains(s)){return false}
        if h.contains_key("tailscale-funnel-request")||matches!(self.mode,Mode::Tail|Mode::Bridge)&&header(h,"tailscale-user-login").is_empty(){return false}
        self.auth.lock().unwrap().valid(h,write)
    }
}
