use super::*;
pub(super) fn heat(state:&mut V,gpu:&V,cfg:&V)->Result<()>{
    let key=text(&gpu["key"]);
    if state["heat"].is_null(){state["heat"]=json!({})}
    if !state["heat"].is_object(){return Err(IO)}
    let hot=opt(cfg,"hotC",85);
    let temp=gpu["tempC"].as_u64();
    if temp.is_some_and(|t|t>=hot){
        state["heat"][key]=true.into()
    }else if temp.is_some_and(|t|t<=hot.saturating_sub(opt(cfg,"heatHysteresisC",7))){
        if let Some(m)=state["heat"].as_object_mut(){m.remove(key);}
    }
    Ok(())
}
pub(super) fn fits(t:&V,g:&V,state:&V,cfg:&V,now:u64)->bool{
    let key=text(&g["key"]);
    let host=text(&g["host"]);
    if g["index"].as_u64().is_none()||state["resources"][key]["enabled"]==false||state["heat"][key]==true||
        !g["error"].is_null()||g["hot"]==true{return false}
    let local=host=="local";
    let active=rows(&state["tickets"]).iter().filter(|a|a["status"]=="granted");
    if g["node"].is_string(){
        return num(&g["usedMB"])==0&&!active.clone().any(|a|a["gpu"]==key||
            a["device"]["host"]==host&&a["device"]["node"]==g["node"])
    }
    if num(&t["ramMB"])>0{
        let free=if local{sessions::metrics::memory().map_or(0,|(n,u)|n.saturating_sub(u)>>20)}else{num(&g["remoteRam"]["availMB"])};
        let held=active.clone().filter(|a|text(&a["gpu"]).split(':').next()==Some(host))
            .fold(0u64,|sum,a|sum.saturating_add(num(&a["ramMB"])));
        if free.saturating_sub(held).saturating_sub(opt(cfg,"ramMarginMB",4096))<num(&t["ramMB"]){return false}
    }
    let (mut reserved,mut pending)=(0u64,0u64);
    for a in active.filter(|a|a["gpu"]==key){
        if a["exclusive"]==true||t["exclusive"]==true{return false}
        let mem=num(&a["memMB"]);
        reserved=reserved.saturating_add(mem);
        if now.saturating_sub(num(&a["grantedAt"]))<opt(cfg,"warmupMs",180000){pending=pending.saturating_add(mem)}
    }
    let used=num(&g["usedMB"]);
    if t["exclusive"]==true{return used<=opt(cfg,"idleMB",3500)}
    if g["idleOnly"]==true&&used.saturating_sub(reserved)>opt(g,"idleMB",2000){return false}
    let occupied=used.saturating_add(pending).max(reserved.saturating_add(base(g,cfg)));
    num(&g["totalMB"]).saturating_sub(occupied).saturating_sub(opt(cfg,"marginMB",1024))>=num(&t["memMB"])
}
pub(super) fn base(g:&V,cfg:&V)->u64{
    opt(g,"reserveBaseMB",if g["host"]=="local"{opt(cfg,"localDisplayReserveMB",4000)}else if g["unified"]==true{56000}else{0})
}
