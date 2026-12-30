use serde_json::{Value as V,json};
const PANES:[&str;4]=["term","chat","code","windows"];
pub fn clean(raw:&V)->V{
    let mut out=json!({});
    for key in ["ach-show-proj-terms","ach-term-group","ach-side-collapsed","ach-side-branches",
        "ccd.dockCollapsed","ccd.tuiKeysOpen","ach.chatLiveScreen","hub.side.allApps","hub.side.appsFolded","hub.side.allFavs"]{
        if matches!(raw[key].as_str(),Some("0"|"1"|"")){out[key]=raw[key].clone()}
    }
    for (k,values) in [("ach-matrix-speed",&["auto","soft"][..]),("ach-font",&["system","mono","jetbrains"]),
        ("ach-term-tab",&["screen","chat","split"])]{
        if raw[k].as_str().is_some_and(|v|values.contains(&v)){out[k]=raw[k].clone()}
    }
    for (k,min,max) in [("ach-side-width",248.,380.),("ach.sidechat.width.v1",280.,720.),("ach.chatPvPct.v1",28.,68.)]{
        let n=raw[k].as_f64().or_else(||raw[k].as_str()?.trim().parse().ok());
        if let Some(n)=n.filter(|n|(min..=max).contains(n)){out[k]=json!(n.to_string())}
    }
    for key in ["ach.dockOrder.v1","ach.dockOpen.term.v1","ach.dockOpen.recent.v1",
        "ach.dockOpen.term.v1:compact","ach.dockOpen.recent.v1:compact","ach.dockSizes.v1"]{
        let Some(v)=raw[key].as_str().filter(|v|v.encode_utf16().count()<=512)else{continue};
        let Ok(obj)=serde_json::from_str::<V>(v)else{continue};
        if key=="ach.dockSizes.v1"{
            let mut sizes=json!({});
            for pane in PANES{
                if obj[pane].as_f64().is_some_and(|n|n>0.&&n<=10000.){sizes[pane]=obj[pane].clone()}
            }
            if sizes!=json!({}){out[key]=json!(sizes.to_string())}
        }else if let Some(list)=obj.as_array(){
            let mut panes=vec![];
            for x in list{
                if !x.as_str().is_some_and(|p|PANES.contains(&p)){panes.clear();break}
                if !panes.contains(&x){panes.push(x)}
            }
            if !panes.is_empty(){out[key]=json!(json!(panes).to_string())}
        }
    }
    out
}
pub fn seed(prefs:&V)->String{
    let Some(at)=prefs["layoutSavedAt"].as_i64().filter(|n|n.unsigned_abs()<=9007199254740991)else{return String::new()};
    let data=json!({"at":at,"values":clean(&prefs["desktopLayout"])});
    format!(";window.HUB_LAYOUT={data}")
}
