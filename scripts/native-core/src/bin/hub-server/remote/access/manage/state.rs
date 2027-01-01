use super::*;
pub(super) fn read()->Result<(File,V)>{
    let f=File::open("data/remote-7777.json")?;
    let mut v=f.read()?.unwrap_or_else(||json!({}));
    if !v.is_object(){return Err(IO)}
    if v.get("vpn").is_none(){v["vpn"]="off".into()}
    if v.get("port").is_none(){v["port"]=7777.into()}
    if v.get("https").is_none(){
        let config=servers::config()?;
        v["https"]=config["tailnetHubHttpsPort"].as_u64()
            .filter(|n|*n==443||(1024..=65535).contains(n)).unwrap_or(0).into()
    }
    if !v["vpn"].is_string(){return Err(IO)}
    port(&v["port"],false)?;port(&v["https"],true)?;
    Ok((f,v))
}
pub(super) fn port(v:&V,off:bool)->Result<u16>{
    let n=v.as_u64().filter(|n|off&&matches!(*n,0|443)||(1024..=65535).contains(n)).ok_or(BAD)?;
    Ok(n as u16)
}
impl Runtime{
    pub(super) fn share(&self,h:&Hub)->Result<V>{
        let mut links=Vec::new();
        let mut urls=Vec::new();
        // The QR is for the first link. Match the phone drawer's preference order.
        let mut vpn:Vec<_>=self.vpn.iter().collect();
        vpn.sort_by_key(|(addr,_)|!vpn::tailscale(addr.ip()));
        for g in self.https.iter().chain(vpn.into_iter().map(|(_,g)|g)).filter(|g|!g.stopped()){
            let mut a=g.auth.lock().unwrap();
            if !a.ready||a.expired()||a.origin.is_empty(){continue}
            links.push(a.link()?);
            urls.push(format!("{}/",a.origin))
        }
        let pinned=self.https.as_ref().filter(|g|!g.stopped()).and_then(|g|g.auth.lock().ok().map(|a|a.origin.clone()))
            .is_some_and(|origin|origins::pinned(&origin));
        let qr=links.first().and_then(|s|crate::relay::qr_image(s)).and_then(|v|
            STANDARD.decode(v.split_once(',')?.1).ok().and_then(|v|String::from_utf8(v).ok()));
        Ok(json!({"nativeRemote":true,"pinnedPwa":pinned,"enabled":true,"listening":!links.is_empty(),"urls":urls,
            "relayFallback":if links.is_empty(){h.relay.phone_link()}else{None},
            "targets":links,"qr":qr,"tailscaleInstalled":tail::exe().is_some(),"validForSeconds":300}))
    }
}
