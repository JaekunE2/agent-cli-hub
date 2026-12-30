use super::*;

// Score the stored index first, then verify and read at most three page blobs.
pub(crate) fn references(id:&str,words:&[String])->Vec<V>{
    let Ok(_guard)=WRITE.read()else{return vec![]};
    let Ok((doc,_))=project::open(id)else{return vec![]};
    let home=doc.home();
    let mut matches=vec![];
    for page in std::iter::once(&home).chain(doc.rows("wiki")){
        let title=text(&page["title"]).to_lowercase();
        let body=text(&page["body"]).to_lowercase();
        let terms=list(&page["terms"]);
        let mut score=0;
        let mut first=None;
        for w in words{
            if title.contains(w){score+=4}
            if body.contains(w)||terms.iter().map(text).any(|t|t.contains(w)||t.chars().count()>=3&&w.starts_with(t)){
                score+=1;
                first.get_or_insert(w);
            }
        }
        if score>0{matches.push((score,page,first))}
    }
    matches.sort_by_key(|(score,page,_)|(-score,std::cmp::Reverse(page["updatedAt"].as_u64())));
    matches.into_iter().take(3).filter_map(|(_,p,word)|{
        let body=doc.content(p).ok()?;
        Some(json!({"title":p["title"],"text":body,"word":word}))
    }).collect()
}
