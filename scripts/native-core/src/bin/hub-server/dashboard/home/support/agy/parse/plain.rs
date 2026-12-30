use super::*;
type Parsed=Option<(&'static str,Option<String>,Vec<V>)>;

pub(super) fn structured(raw:&str)->Parsed{
    let v:V=serde_json::from_str(raw.get(raw.find('{')?..=raw.rfind('}')?)?).ok()?;
    let data=&v["command"]["data"];
    let mut groups=vec![];
    for item in data["groups"].as_array()?.iter().take(64){
        let Some(name)=label(text(&item["name"]))else{continue};
        let mut row=json!({"name":name,"models":models(text(&item["description"]))});
        for b in rows(&item["buckets"]).iter().take(16){
            let Some(n)=number(&b["remaining_fraction"])else{continue};
            let window=b["window"].as_str().unwrap_or(text(&b["name"]));
            bucket(&mut row,window,n*100.,text(&b["reset_time"]));
        }
        groups.push(row)
    }
    Some(("cli-json",email(text(&data["account"])).or_else(||email(text(&v["account"]))),groups))
}
pub(super) fn lines(raw:&str)->Parsed{
    let mut groups:Vec<V>=vec![];
    for line in raw.lines().take(1024){
        let mut cols=line.split('\t').map(str::trim);
        let Some(name)=cols.next().and_then(label)else{continue};
        let Some(window)=cols.next()else{continue};
        let Some(value)=cols.next().and_then(|s|s.strip_suffix('%'))
            .and_then(|s|s.parse::<f64>().ok()).filter(|f|f.is_finite())else{continue};
        let at=groups.iter().position(|v|v["name"]==name).unwrap_or(groups.len());
        if at>=64{continue}
        if at==groups.len(){groups.push(json!({"name":name,"models":""}))}
        bucket(&mut groups[at],window,value,cols.next().unwrap_or(""));
    }
    Some(("cli-tsv",None,groups))
}
