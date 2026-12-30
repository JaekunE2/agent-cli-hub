use super::*;
pub(super) fn estimate(owner:&str,events:&[&Event],plans:&V,state:&mut V)->V{
    let mut basis=plans["weeklyBasisUsd"][owner].as_f64().filter(|n|*n>0.);
    let mut plan=text(&plans["plans"][owner]);
    if plan.is_empty(){plan=events.iter().rev().find_map(|e|(!e.plan.is_empty()).then_some(e.plan.as_str())).unwrap_or("")}
    let (monthly,default)=match plan{
        "plus"=>(20,50.),"pro_100"=>(100,250.),"pro_200_10x"=>(200,500.),"pro_200_20x"=>(200,1000.),
        "pro_200"=>(200,0.),"pro_500"=>(500,0.),_=>(0,0.)
    };
    let custom=basis.is_some();
    if !custom&&default>0.{basis=Some(default)}
    let mut sums=[0.;3];
    let mut unknown=Set::new();
    let mut last=0;
    let mut seen=None;
    let mut local=0;
    for e in events{
        let (parts,other)=price(e);
        if other&&!e.model.is_empty(){unknown.insert(&e.model);}
        for (a,b) in sums.iter_mut().zip(parts){*a+=b}
        if parts.iter().any(|n|*n>0.){local=e.at}
        last=e.end;
        if let Some(p)=e.used{seen=Some((e.at,p,sums.iter().sum::<f64>()))}
    }
    let name=(!plan.is_empty()).then_some(plan);
    let total=sums.iter().sum::<f64>();
    let mut out=json!({"account":owner,"costUsd":total,"fallbackModels":unknown,"reset":last,
        "subscription":{"plan":name,"monthlyListUsd":(monthly>0).then_some(monthly)},"tier":name,
        "breakdown":{"uncachedUsd":sums[0],"cachedUsd":sums[1],"outputUsd":sums[2]},
        "percent":null,"accountUsed":seen.map(|v|v.1),"anchorAt":seen.map(|v|v.0)});
    if let Some(prior)=basis{
        if custom{out["basisSource"]="configured-prior".into()}
        tracker::apply(&mut out,state,prior,total,seen,local);
    }
    out
}
