use super::*;
use lopdf::{dictionary,Document,Dictionary,Stream,Object,ObjectId,LoadOptions};
#[path="pdf/copy.rs"]
mod copy;
#[path="pdf/picture.rs"]
mod picture;
fn selection(s:&str,total:usize)->Result<Vec<usize>>{
    let number=|v:&str|v.parse::<usize>().ok().filter(|_|v.bytes().all(|c|c.is_ascii_digit())).ok_or(BAD);
    let mut pages=vec![];
    for item in s.split(',').map(str::trim){
        let (a,b)=item.split_once('-').unwrap_or((item,item));
        let (a,b)=(number(a)?,number(b)?);
        if a==0||a>b||b>total||pages.len()+b-a>=200{return Err(BAD)}
        pages.extend(a-1..b);
    }
    Ok(pages)
}
pub(super) fn run(id:&str,src:Vec<Vec<u8>>,pages:&str)->Result<Vec<u8>>{
    let mut pdf=Document::with_version("1.7");
    let parent=pdf.new_object_id();
    let mut kids=vec![];
    let mut pixels=40_000_000;
    for bytes in src{
        if id=="images-pdf"{
            let page=picture::add(&mut pdf,parent,bytes,&mut pixels)?;
            kids.push(page.into())
        }else{
            copy::add(&mut pdf,&mut kids,parent,&bytes,id,pages)?
        }
    }
    if kids.is_empty(){return Err(BAD)}
    pdf.objects.insert(parent,dictionary!{"Type"=>"Pages","Count"=>kids.len() as i64,"Kids"=>kids}.into());
    let root=pdf.add_object(dictionary!{"Type"=>"Catalog","Pages"=>parent});
    pdf.trailer.set("Root",root);
    pdf.prune_objects();
    let mut out=vec![];
    pdf.save_to(&mut out).map_err(|_|FAIL)?;
    if out.len()>134217728{return Err(StatusCode::PAYLOAD_TOO_LARGE)}
    Ok(out)
}
#[test]
fn explicit_selection(){
    assert_eq!(selection("2,1-2",3).unwrap(),[1,0,1]);
    for s in ["","0","3-1","1-201","2,,3","4-","-1"]{assert!(selection(s,300).is_err())}
}
