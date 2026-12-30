use super::*;
fn region(r:&V)->Option<V>{
    for (a,b) in [("x","w"),("y","h")]{
        let (x,w)=(r[a].as_f64()?,r[b].as_f64()?);
        if !(0.0..=1.0).contains(&x)||w<=0.0||w>1.0||x+w>1.000001{return None}
    }
    Some(pick(r,"x y w h"))
}
pub(super) fn parse(c:&V,e:&V)->Option<V>{
    let regions=c["regions"].as_array()?;
    let color=c["color"].as_str()?;
    if !(1..=16).contains(&regions.len())||!matches!(color,""|"red"|"grayscale")||
        e.get("colorCheck").is_some_and(|v|!v.is_boolean()){return None}
    let regions=regions.iter().map(region).collect::<Option<Vec<_>>>()?;
    let base=c.get("baseline")?;
    let baseline=if base.is_null(){V::Null}else{
        let area=base["width"].as_u64()?.checked_mul(base["height"].as_u64()?)?;
        if !(1..=4000000).contains(&area)||!pixel(&base["all"])||!pixel(&base["outside"]){return None}
        pick(base,"width height all outside")
    };
    let status=match text(&e["scope"]){
        "unavailable"=>"unknown",
        "inside" if e["colorCheck"]!=false=>"pass",
        "outside"|"inside"|"unchanged"|"size"=>"fail",
        _=>return None
    };
    let comment=text(&c["comment"]).chars().take(3000).collect::<String>();
    Some(json!({"criteria":{"regions":regions,"color":color,"comment":comment,"baseline":baseline},
        "evidence":pick(e,"scope colorCheck"),"status":status}))
}
