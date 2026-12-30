use super::*;
pub fn check(last:Option<(u64,std::path::PathBuf)>,c:&V,sha:Option<String>,errors:&mut Vec<String>)->V{
    let Some((n,path))=last else{
        errors.push(format!("채택 논문 {}편과의 블라인드 비교(paper-review.exe benchmark) 결과 없음",c["benchmark_papers"].as_u64().unwrap_or(5)));
        return V::Null
    };
    let Some(v)=read(&path).filter(V::is_object) else{
        errors.push(format!("benchmark_r{n}.json을 읽을 수 없음 — venue-benchmark.js를 다시 실행"));
        return V::Null
    };
    if v["pdf_sha"].as_str()!=sha.as_deref(){errors.push(format!("최신 비교(r{n})가 이전 PDF 기준 — 현재 PDF로 다시 비교"))}
    if v["valid_ranking"]==false{errors.push("순위 누락 또는 중복 · 비교 재실행 필요".into())}
    let runs=v["runs"].as_array().map_or(0,Vec::len) as u64;
    let min=c["benchmark_runs"].as_u64().unwrap_or(2);
    if runs<min{errors.push(format!("비교 실행 {runs}회 < {min}회"))}
    let max=c["benchmark_max_rank"].as_u64().unwrap_or(3);
    if !matches!(v["worst_rank"].as_u64(),Some(rank) if rank>0&&rank<=max){
        errors.push(format!("비교 순위 {}위/{}편 (최저 기준) > {max}위",v["worst_rank"],v["n_papers"]));
    }
    json!({"round":n,"worst":v["worst_rank"],"mean":v["mean_rank"],"of":v["n_papers"],"runs":runs})
}
