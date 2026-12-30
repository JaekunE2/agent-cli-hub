use super::*;
pub(super) fn chart(commits:&[V])->String{
    if commits.is_empty(){return String::new()}
    let mut out=String::from("gitGraph");
    for item in commits.iter().take(18).rev(){
        let hash=text(&item["short"]);
        if hash.is_empty()||!hash.bytes().all(|b|b.is_ascii_hexdigit()){continue}
        out.push_str(&format!("\n  commit id: \"{hash}\""));
        if let Some(tag)=item["refs"].as_array().into_iter().flatten().filter_map(V::as_str).find(|s|!s.starts_with("HEAD")){
            let name=tag.chars().take(36).map(|c|if c.is_alphanumeric()||"_.-/ ".contains(c){c}else{'_'}).collect::<String>();
            out.push_str(&format!(" tag: \"{name}\""));
        }
    }
    out
}
#[cfg(test)]
#[test]
fn branch_label_cannot_inject_graph_syntax(){
    let commits=[json!({"short":"abc1234","refs":["HEAD", "team/prefix\"<img>"]}),json!({"short":"a1b2c3d"})];
    assert_eq!(chart(&commits),"gitGraph\n  commit id: \"a1b2c3d\"\n  commit id: \"abc1234\" tag: \"team/prefix__img_\"");
}
