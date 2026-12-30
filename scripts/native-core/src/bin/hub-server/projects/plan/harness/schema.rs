use super::*;
use std::sync::LazyLock;
pub(super) static DEFAULT:LazyLock<V>=LazyLock::new(||{
    json!({"roles":serde_json::from_str::<V>(include_str!("roles.json")).unwrap(),
        "adapters":serde_json::from_str::<V>(include_str!("adapters.json")).unwrap(),"updatedAt":0})
});
pub(super) fn merge(old:&V,patch:&V)->Option<V>{
    let mut out=old.clone();
    patch.as_object()?;
    if let Some(at)=patch.get("updatedAt"){out["updatedAt"]=json!(at.as_u64()?)}
    for section in ["roles","adapters"]{
        let Some(data)=patch.get(section)else{continue};
        for (id,v) in data.as_object()?{
            let dst=out[section].get_mut(id)?;
            for (k,val) in v.as_object()?{
                match k.as_str(){
                    "id" if val==id=>continue,
                    "readOnly" if section=="roles"=>{dst[k]=json!(val.as_bool()?);continue},
                    _=>{}
                }
                let max=match k.as_str(){
                    "label"=>80,"rules" if section=="adapters"=>2000,
                    "template" if section=="roles"=>3000,
                    "writableGlobs" if section=="roles"=>500,
                    "account"|"model"|"effort"|"agent" if section=="roles"=>160,
                    _=>return None
                };
                let s=val.as_str()?.trim();
                if s.encode_utf16().count()>max||s.contains('\0'){return None}
                dst[k]=json!(s);
            }
            if section=="roles"{
                if !matches!(text(&dst["agent"]),""|"codex"|"claude"|"agy"|"cursor"){return None}
                if dst["agent"]=="agy"&&id=="review"&&dst["model"]=="gemini-4-argon-high"{
                    dst["model"]=json!("gemini-4-neon-high")
                }
                let b=dst.clone();
                settings::choice(dst,&b,false)?;
            }
        }
    }
    Some(out)
}
#[test]
fn patch_preserves_other_roles_and_defaults(){
    let v=merge(&DEFAULT,&json!({"roles":{"review":{"model":"gemini-4-argon-high"}}})).unwrap();
    assert_eq!(v["roles"]["review"]["model"],"gemini-4-neon-high");
    assert_eq!(v["roles"]["dev"],DEFAULT["roles"]["dev"]);
    assert!(merge(&v,&json!({"roles":{"dev":{"agent":"shell"}}})).is_none())
}
