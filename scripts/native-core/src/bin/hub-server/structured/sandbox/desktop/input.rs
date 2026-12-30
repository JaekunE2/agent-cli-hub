use super::*;
const BAD:Fail=(Code::BAD_REQUEST,"Sandbox 입력 또는 좌표를 확인하세요.");

pub(super) fn events(v:&V)->Result<Vec<V>>{
    v.as_array().filter(|a|a.len()<=64).ok_or(BAD)?.iter().map(|e|{
        let kind=text(&e["type"]);
        match kind{
            "text"=>{
                let s=e["text"].as_str().filter(|s|s.encode_utf16().count()<=512).ok_or(BAD)?;
                return Ok(json!({"type":kind,"text":s}))
            }
            "key"=>{
                let key=num(&e["key"]);
                if !matches!(key,8|9|13|19|20|27|32..=40|45|46|48..=57|65..=90|112..=123){return Err(BAD)}
                return Ok(json!({"type":kind,"key":key,"ctrl":e["ctrl"]==true,"alt":e["alt"]==true,"shift":e["shift"]==true}))
            }
            "release"=>return Ok(json!({"type":kind})),
            _=>(),
        }
        let coord=|k:&str|e[k].as_f64().filter(|n|(0.0..=1.).contains(n)).ok_or(BAD);
        let mut out=json!({"type":kind,"x":coord("x")?,"y":coord("y")?});
        match kind{
            "move"=>(),
            "down"|"up" if matches!(e["button"].as_u64(),Some(0..=2))=>out["button"]=e["button"].clone(),
            "wheel" if matches!(e["delta"].as_i64(),Some(-120|120))=>out["delta"]=e["delta"].clone(),
            _=>return Err(BAD),
        }
        Ok(out)
    }).collect()
}

#[test]
fn input_is_bounded(){
    let v=events(&json!([{"type":"key","key":13,"ctrl":true,"extra":"x"},{"type":"move","x":0.2,"y":1}])).unwrap();
    assert!(v[0].get("extra").is_none());
    assert_eq!(v[0]["ctrl"],true);
    for item in [json!({"type":"down","x":1.1,"y":0,"button":0}),json!({"type":"key","key":91}),
        json!({"type":"text","text":"a".repeat(513)}),json!({"type":"exec"})]{
        assert!(events(&json!([item])).is_err());
    }
    assert!(events(&json!(vec![json!({"type":"release"});65])).is_err());
}
