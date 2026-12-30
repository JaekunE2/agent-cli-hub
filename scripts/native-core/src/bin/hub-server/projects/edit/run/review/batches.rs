use super::*;
fn split(mut groups:Vec<Vec<usize>>,n:usize)->Vec<Vec<usize>>{
    let mut bins=vec![vec![];n];
    groups.sort_by_key(|g|std::cmp::Reverse(g.len()));
    for group in groups{bins.iter_mut().min_by_key(|a|a.len()).unwrap().extend(group)}
    bins
}
pub(super) fn limit(p:&V)->usize{p["maxConcurrent"].as_u64().unwrap_or(2).clamp(1,4) as usize}
pub(super) fn parts(items:&[V],max:usize)->Vec<Vec<usize>>{
    let mut files:Vec<(&str,Vec<usize>)>=vec![];
    let mut other=vec![];
    for (n,item) in items.iter().enumerate(){
        if item["reused"]==true{continue}
        let Some(key)=item["file"].as_str()else{other.push(vec![n]);continue};
        if let Some((_,group))=files.iter_mut().find(|a|a.0==key){group.push(n)}
        else{files.push((key,vec![n]))}
    }
    let count=max.min(files.len());
    let dynamic=max.min(other.len().div_ceil(3));
    let mut result=split(files.into_iter().map(|x|x.1).collect(),count);
    result.extend(split(other,dynamic));
    if items.is_empty(){result.push(vec![])}
    result
}
#[test]
fn related_checks_stay_together_and_cached_items_are_skipped(){
    let items=json!([{"file":"x"},{},{"file":"y"},{},{"file":"x"},{"reused":true},{},{}]);
    assert_eq!(parts(rows(&items),4),vec![vec![0,4],vec![2],vec![1,6],vec![3,7]]);
    assert_eq!(parts(rows(&items),1),vec![vec![0,4,2],vec![1,3,6,7]]);
    assert_eq!(parts(rows(&json!([{"reused":true}])),1).len(),0);
    assert_eq!(parts(&[],1).len(),1)
}
