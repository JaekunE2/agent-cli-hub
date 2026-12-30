use super::*;
mod rank;
pub(super) fn finish(mut nodes:Vec<V>,issues:Vec<V>,services:BTreeSet<&str>,full:bool)->V{
    let mut graph=links::resolve(&mut nodes);
    for node in &mut nodes{rank::set(node)}
    nodes.sort_by_key(|v|std::cmp::Reverse((v["importanceScore"].as_u64(),rows(&v["importedBy"]).len(),v["lines"].as_u64())));
    let parts=rank::parts(&nodes);
    let count=|k:&str|issues.iter().filter(|r|r["severity"]==k).count();
    let (critical,warn,info)=(count("critical"),count("warn"),count("info"));
    let score=100usize.saturating_sub(critical*22+warn*8+info*3).max(20);
    let stats=json!({"files":nodes.len(),"lines":nodes.iter().filter_map(|v|v["lines"].as_u64()).sum::<u64>(),
        "endpoints":graph.endpoints,"apiCalls":graph.calls,"matchedCalls":graph.matched,"edges":graph.edges.len()});
    if !full{nodes.truncate(120);graph.edges.truncate(300)}
    json!({"exists":true,"stats":stats,"parts":parts,"externalServices":services,"endpoints":graph.samples,
        "nodes":nodes,"edges":graph.edges,"edgesClipped":graph.clipped,
        "health":{"score":score,"criticalCount":critical,"warnCount":warn,"infoCount":info,"issues":issues}})
}
