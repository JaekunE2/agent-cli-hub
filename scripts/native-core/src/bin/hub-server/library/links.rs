use serde_json::{json,Value as V};
use names::{Names,MANY};
macro_rules! re{
    ($s:literal)=>{{
        static RE:std::sync::LazyLock<regex::Regex>=std::sync::LazyLock::new(||regex::Regex::new($s).unwrap());
        &*RE
    }};
}
#[path="index/names.rs"] mod names;
#[path="index/listed.rs"] mod listed;
#[path="index/refs.rs"] mod refs;
#[path="index/signals.rs"] mod signals;
#[cfg(test)] #[path="index/check.rs"] mod check;
fn nfc(s:&str)->String{icu_normalizer::ComposingNormalizerBorrowed::new_nfc().normalize(s).into_owned()}
fn key(s:&str)->String{
    let s=nfc(s.trim()).to_lowercase();
    s.strip_suffix(".md").unwrap_or(&s).into()
}

pub fn inspect(pages:&mut [V],index:Option<&str>)->V{
    let mut names=Names::default();
    let mut budget=100_001;
    let mut signals=vec![];
    let now=chrono::Utc::now().timestamp_millis() as f64;
    for (i,p) in pages.iter_mut().enumerate(){
        let sig=signals::scan(p["text"].as_str().unwrap_or(""),p["id"].as_str().unwrap_or(""),&mut budget);
        names.register(i,p,&sig);
        signals.push(sig);
        p["stale"]=json!(p["mtime"].as_f64().is_some_and(|t|now-t>15552000000.0));
        for k in ["back","out","broken","ambiguous"]{p[k]=json!([])}
    }
    for (i,sig) in signals.iter().enumerate(){
        let mut seen=std::collections::HashSet::new();
        for r in &sig.refs{
            let id=&r.target;
            let hit=if r.exact{names.paths.get(id)}else{names.names.get(id).or_else(||names.titles.get(id))};
            let mut name=id.clone();
            let issue=match hit.copied(){
                None=>"broken",
                Some(MANY)=>"ambiguous",
                Some(j)=>{
                    let count=r.section.as_ref().map_or(1,|h|*signals[j].headings.get(h).unwrap_or(&0));
                    if count==1{
                        if i!=j&&seen.insert(j){
                            let from=pages[i]["id"].clone();
                            let to=pages[j]["id"].clone();
                            pages[i]["out"].as_array_mut().unwrap().push(to);
                            pages[j]["back"].as_array_mut().unwrap().push(from);
                        }
                        continue
                    }
                    name.push('#');
                    name.push_str(r.section.as_ref().unwrap());
                    if count==0{"broken"}else{"ambiguous"}
                }
            };
            pages[i][issue].as_array_mut().unwrap().push(json!(name))
        }
    }
    for p in pages.iter_mut(){
        p["duplicate"]=json!(names.titles.get(&key(p["title"].as_str().unwrap_or("")))==Some(&MANY));
        p["isolated"]=json!(["back","out","broken","ambiguous"].iter().all(|k|p[*k].as_array().unwrap().is_empty()));
    }
    let mut result=listed::mark(pages,&names,index);
    if budget==0{result["truncated"]=json!(true)}
    result
}
