use super::*;
pub fn label(i:usize)->String{((i as u8+b'A') as char).to_string()}
pub fn shuffle(order:&mut [usize])->Result<(),Error>{
    let last=order.to_vec();
    for i in (1..order.len()).rev(){
        let j=getrandom::u32().map_err(|_|"randomness unavailable")? as usize%(i+1);
        order.swap(i,j);
    }
    if last==order{order.rotate_left(1)}
    Ok(())
}
pub fn parse(k:usize,answer:&str,ours:&str,order:Vec<V>)->(V,Option<usize>,String){
    let r:V=answer.rsplit_once("RANKING_JSON:").and_then(|(_,s)|serde_json::from_str(s.trim()).ok()).unwrap_or_default();
    let ranking:Vec<_>=r["ranking"].as_array().into_iter().flatten()
        .map(|v|v.as_str().unwrap_or("").trim().to_ascii_uppercase().trim_start_matches("PAPER").trim().to_owned()).collect();
    let mut sorted=ranking.clone();
    sorted.sort();
    let valid=sorted.iter().cloned().eq((0..order.len()).map(label));
    let pos=ranking.iter().position(|s|s==ours).filter(|_|valid).map(|i|i+1);
    let names=order.iter().map(|v|format!("{}={}",v["label"].as_str().unwrap(),v["paper"].as_str().unwrap())).collect::<Vec<_>>().join(", ");
    let line=if valid{ranking.join(" → ")}else{"순위 누락 또는 중복 · 검증 실패".into()};
    let row=json!({"run":k,"order":order,"ranking":ranking,"scores":r["scores"],"ours_label":ours,"ours_rank":pos});
    (row,pos,format!("라벨: {names}\n순위: {line}"))
}
