use super::*;
#[derive(Default)]
pub(super) struct Graph{
    pub edges:Vec<V>,pub matched:usize,pub calls:usize,pub endpoints:usize,
    pub samples:Vec<V>,pub clipped:bool,seen:HashSet<(usize,usize,bool)>,
}
impl Graph{
    fn edge(&mut self,i:usize,j:usize,ids:&[String],api:bool,label:&str){
        if i==j{return}
        if self.edges.len()>=6000{self.clipped=true;return}
        if self.seen.insert((i,j,api)){
            self.edges.push(json!({"from":ids[i],"to":ids[j],"kind":if api{"api"}else{"import"},"label":label}))
        }
    }
}
pub(super) fn resolve(nodes:&mut [V])->Graph{
    let mut out=Graph::default();
    let mut urls=std::collections::BTreeMap::<String,BTreeSet<usize>>::new();
    let ids=nodes.iter().map(|n|s(&n["id"]).to_owned()).collect::<Vec<_>>();
    let index=ids.iter().enumerate().map(|(i,id)|(id.as_str(),i)).collect::<HashMap<_,_>>();
    let mut back=vec![Vec::new();nodes.len()];
    for (i,v) in nodes.iter().enumerate(){
        for endpoint in rows(&v["endpoints"]){
            out.endpoints+=1;
            if out.samples.len()<120{out.samples.push(endpoint.clone())}
            urls.entry(s(&endpoint["path"]).into()).or_default().insert(i);
        }
        for name in rows(&v["imports"]){
            if let Some(&j)=index.get(s(name)){
                back[j].push(ids[i].as_str());
                out.edge(i,j,&ids,false,"")
            }
        }
    }
    for (i,v) in nodes.iter_mut().enumerate(){
        v["importedBy"]=json!(back[i]);
        for call in rows(&v["calls"]){
            out.calls+=1;
            let url=s(&call["path"]);
            let mut matches=BTreeSet::<&usize>::new();
            for pos in url.match_indices('/').map(|(n,_)|n).chain([url.len()]){
                if let Some(dest)=urls.get(&url[..pos]){matches.extend(dest)}
            }
            for (prefix,dest) in urls.range(url.to_owned()..).take(64){
                if !prefix.starts_with(url){break}
                matches.extend(dest);
            }
            if !matches.is_empty(){out.matched+=1}
            for &j in matches{out.edge(i,j,&ids,true,url)}
        }
    }
    out
}
