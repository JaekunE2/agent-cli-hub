use super::*;
impl Runtime{
    pub(super) async fn settings(&mut self,h:&Hub,b:Option<&V>,share:bool)->Result<V>{
        // Opening the phone drawer must not bind listeners or change network settings.
        if share{return self.share(h)}
        let (file,mut prefs)=state::read()?;
        let mut f=Some(file);
        let mut issue="";
        let opts=tokio::task::spawn_blocking(vpn::interfaces).await.map_err(|_|IO)?;
        let change=b.is_some_and(|v|v["kind"]=="vpn");
        if let Some(b)=b{
            match text(&b["kind"]){
                "vpn"=>{
                    let name=b["vpn"].as_str().ok_or(BAD)?;
                    if name!="off"&&opts.get(name).is_none_or(|v|v.is_empty()){return Err(BAD)}
                    prefs["vpn"]=name.into();prefs["port"]=state::port(&b["port"],false)?.into();
                }
                "https"=>self.service(h,&mut prefs,Some((f.take().ok_or(IO)?,state::port(&b["port"],true)?))).await?,
                _=>return Err(BAD),
            }
        }
        let ips=opts.get(text(&prefs["vpn"])).map_or(&[][..],Vec::as_slice);
        let p=state::port(&prefs["port"],false)?;
        match vpn::prepare(h,&self.vpn,ips,p).await{
            Ok((gates,listeners))=>{
                if change{f.ok_or(IO)?.save(&prefs)?}
                for (addr,g) in &self.vpn{if !gates.contains_key(addr){g.shutdown()}}
                for (g,l) in listeners{g.serve(l)}
                self.vpn=gates;
            }
            Err(e) if change=>return Err(e),
            Err(e)=>{issue=e.1;self.vpn.retain(|a,g|{
                let keep=ips.contains(&a.ip())&&a.port()==p;
                if !keep{g.shutdown()}
                keep
            });}
        }
        if b.is_none()&&self.https.as_ref().is_none_or(|g|g.stopped()){
            if let Err(e)=self.service(h,&mut prefs,None).await{issue=e.1}
        }
        let urls:Vec<_>=self.https.iter().filter(|g|!g.stopped())
            .map(|g|format!("{}/",g.auth.lock().unwrap().origin)).collect();
        let ips:Vec<_>=self.vpn.keys().map(|a|a.ip()).collect();
        Ok(json!({"options":opts,"ips":ips,"urls":urls,"local":h.port,"locked":false,"issue":issue,
            "https":prefs["https"],"vpn":prefs["vpn"],"port":p}))
    }
}
