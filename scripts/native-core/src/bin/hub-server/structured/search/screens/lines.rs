use super::*;
pub(super) fn select(v:&V,t:&V,f:&Filter,token:&str)->Option<(String,V)>{
    let lines=v["lines"].as_array()?;
    let clean=|s:&str|crate::redaction::clean(s,token);
    let mut found=vec![false;f.terms.len()];
    let mut total=0;
    let mut hits=VecDeque::new();
    let mut private=false;
    for (i,line) in lines.iter().enumerate(){
        let line=text(line);
        private|=line.contains("-----BEGIN ")&&line.contains("PRIVATE KEY");
        if private{
            if line.contains("-----END ")&&line.contains("PRIVATE KEY"){private=false}
            continue
        }
        if line.len()>16384||line.contains("Hub memory v1:")||line.contains("[[HUB_PROGRESS|"){continue}
        let row=clean(line.trim());
        let mut hit=false;
        if let Some(re)=&f.pattern{hit=re.is_match(&row)}
        else{
            let low=row.to_lowercase();
            for (slot,term) in found.iter_mut().zip(&f.terms){
                if low.contains(term){*slot=true;hit=true}
            }
        }
        if hit{
            total+=1;
            if hits.len()>=6{hits.pop_front();}
            hits.push_back(json!({"line":i,"text":row.chars().take(240).collect::<String>()}))
        }
    }
    if total==0||found.contains(&false){return None}
    Some((t["sessionId"].as_str()?.into(),json!({"id":t["pid"],"title":clean(text(&t["title"])),"total":total,"hits":hits})))
}
#[test]
fn screen_terms_span_lines_without_secrets(){
    let t=json!({"pid":1,"sessionId":"test","title":"redact-me"});
    let f=Filter::parse(&Params::from([("q".into(),"one 둘".into())])).unwrap();
    let rows=json!({"lines":["one","-----BEGIN PRIVATE KEY-----","둘","-----END PRIVATE KEY-----"]});
    assert!(select(&rows,&t,&f,"redact-me").is_none());
    let rows=json!({"lines":["one","둘 redact-me","one","one","one","one","one"]});
    let (_,result)=select(&rows,&t,&f,"redact-me").unwrap();
    assert_eq!(result["total"],7);
    assert_eq!(result["hits"][0]["line"],1);
    assert!(!result.to_string().contains("redact-me"));
}

