use super::*;
mod image;

fn pixel(v:&V)->bool{v.as_u64().is_some_and(|n|n<=u32::MAX as u64)}
fn count(v:&V)->bool{v.as_u64().is_some_and(|n|n<=9_007_199_254_740_991)}
pub(super) fn parse(b:&V)->Option<V>{
    let (c,e)=(&b["criteria"],&b["evidence"]);
    let (want,got)=(&c["expected"],&e["actual"]);
    let (criteria,evidence,ok)=match text(&b["kind"]){
        "data" if count(want)&&count(got)=>(pick(c,"expected"),pick(e,"actual"),want==got),
        "html" if (1..=180).contains(&want.as_str()?.encode_utf16().count())&&
            got.as_str()?.encode_utf16().count()<=180&&pixel(&c["outside"])&&pixel(&e["outside"])=>{
            let changed=c["outside"]!=e["outside"];
            let mut report=pick(e,"actual outside");
            report["outsideChanged"]=json!(changed);
            (pick(c,"expected outside"),report,!changed&&want==got)
        },
        "image"=>return image::parse(c,e),
        _=>return None
    };
    Some(json!({"criteria":criteria,"evidence":evidence,"status":if ok{"pass"}else{"fail"}}))
}

pub(super) fn thumbnail(v:&V)->bool{
    let s=text(v);
    let Some(b)=s.strip_prefix("data:image/png;base64,")else{return false};
    let raw=b.trim_end_matches('=');
    s.len()<=260000&&!raw.is_empty()&&b.len()-raw.len()<=2&&
        raw.bytes().all(|i|i.is_ascii_alphanumeric()||matches!(i,b'+'|b'/'))
}

#[cfg(test)]
mod tests{
    use super::parse;
    use serde_json::{json,Value as V};

    fn img(regions:V,color:&str,baseline:V,evidence:V)->V{
        json!({"kind":"image","criteria":{"regions":regions,"color":color,"baseline":baseline},"evidence":evidence})
    }

    #[test]
    fn data_counts_and_boundaries(){
        let max=9_007_199_254_740_991u64;
        assert_eq!(parse(&json!({"kind":"data","criteria":{"expected":0},"evidence":{"actual":0}})).unwrap()["status"],"pass");
        assert_eq!(parse(&json!({"kind":"data","criteria":{"expected":max},"evidence":{"actual":max}})).unwrap()["status"],"pass");
        assert_eq!(parse(&json!({"kind":"data","criteria":{"expected":1},"evidence":{"actual":2}})).unwrap()["status"],"fail");
        for bad in [json!(max+1),json!(-1),json!(1.5),json!("1")]{
            assert!(parse(&json!({"kind":"data","criteria":{"expected":bad},"evidence":{"actual":1}})).is_none());
            assert!(parse(&json!({"kind":"data","criteria":{"expected":1},"evidence":{"actual":bad}})).is_none());
        }
    }

    #[test]
    fn html_limits_and_outside_change(){
        let ok_max="a".repeat(180);
        let too_long="a".repeat(181);
        let pass=parse(&json!({"kind":"html","criteria":{"expected":ok_max,"outside":u32::MAX},"evidence":{"actual":ok_max,"outside":u32::MAX}})).unwrap();
        assert_eq!(pass["status"],"pass");
        assert_eq!(pass["evidence"]["outsideChanged"],false);
        let empty_actual=parse(&json!({"kind":"html","criteria":{"expected":"ok","outside":0},"evidence":{"actual":"","outside":0}})).unwrap();
        assert_eq!(empty_actual["status"],"fail");
        assert_eq!(empty_actual["evidence"]["outsideChanged"],false);
        let changed=parse(&json!({"kind":"html","criteria":{"expected":"ok","outside":10},"evidence":{"actual":"ok","outside":11}})).unwrap();
        assert_eq!(changed["status"],"fail");
        assert_eq!(changed["evidence"]["outsideChanged"],true);
        assert!(parse(&json!({"kind":"html","criteria":{"expected":"","outside":0},"evidence":{"actual":"","outside":0}})).is_none());
        assert!(parse(&json!({"kind":"html","criteria":{"expected":too_long,"outside":0},"evidence":{"actual":"ok","outside":0}})).is_none());
        assert!(parse(&json!({"kind":"html","criteria":{"expected":"ok","outside":0},"evidence":{"actual":too_long,"outside":0}})).is_none());
        assert!(parse(&json!({"kind":"html","criteria":{"expected":"ok","outside":u64::from(u32::MAX)+1},"evidence":{"actual":"ok","outside":0}})).is_none());
        assert!(parse(&json!({"kind":"html","criteria":{"expected":"ok","outside":0},"evidence":{"actual":"ok","outside":u64::from(u32::MAX)+1}})).is_none());
    }

    #[test]
    fn image_regions_colors_baseline_and_unknown(){
        let box_ok=json!([{"x":0.0,"y":0.0,"w":1.0,"h":1.0}]);
        let base_ok=json!({"width":2000,"height":2000,"all":u32::MAX,"outside":0});
        assert_eq!(parse(&img(box_ok.clone(),"red",V::Null,json!({"scope":"inside"}))).unwrap()["status"],"pass");
        assert_eq!(parse(&img(box_ok.clone(),"grayscale",base_ok.clone(),json!({"scope":"inside","colorCheck":true}))).unwrap()["status"],"pass");
        assert_eq!(parse(&img(box_ok.clone(),"",V::Null,json!({"scope":"inside","colorCheck":false}))).unwrap()["status"],"fail");
        assert_eq!(parse(&img(box_ok.clone(),"",V::Null,json!({"scope":"outside"}))).unwrap()["status"],"fail");
        assert_eq!(parse(&img(box_ok.clone(),"",V::Null,json!({"scope":"unavailable"}))).unwrap()["status"],"unknown");

        assert!(parse(&img(json!([]),"",V::Null,json!({"scope":"inside"}))).is_none());
        let too_many:Vec<V>=(0..17).map(|_|json!({"x":0.0,"y":0.0,"w":0.1,"h":0.1})).collect();
        assert!(parse(&img(V::Array(too_many),"",V::Null,json!({"scope":"inside"}))).is_none());
        for bad_box in [
            json!([{"x":-0.1,"y":0.0,"w":0.5,"h":0.5}]),
            json!([{"x":0.0,"y":0.0,"w":0.0,"h":0.5}]),
            json!([{"x":0.6,"y":0.0,"w":0.5,"h":0.5}]),
            json!([{"x":0.0,"y":0.6,"w":0.5,"h":0.5}]),
        ]{
            assert!(parse(&img(bad_box,"",V::Null,json!({"scope":"inside"}))).is_none());
        }
        assert!(parse(&img(box_ok.clone(),"blue",V::Null,json!({"scope":"inside"}))).is_none());
        assert!(parse(&img(box_ok.clone(),"",V::Null,json!({"scope":"inside","colorCheck":"yes"}))).is_none());
        assert!(parse(&img(box_ok.clone(),"",V::Null,json!({"scope":"other"}))).is_none());
        for bad_base in [
            json!({"width":0,"height":10,"all":0,"outside":0}),
            json!({"width":2001,"height":2000,"all":0,"outside":0}),
            json!({"width":10,"height":10,"all":u64::from(u32::MAX)+1,"outside":0}),
            json!({"width":10,"height":10,"all":0,"outside":-1}),
        ]{
            assert!(parse(&img(box_ok.clone(),"",bad_base,json!({"scope":"inside"}))).is_none());
        }
    }
}
