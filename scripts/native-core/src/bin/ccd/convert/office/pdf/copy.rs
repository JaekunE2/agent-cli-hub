use super::*;
fn inherit(input:&Document,id:ObjectId)->Result<Dictionary>{
    let mut page=input.get_dictionary(id).map_err(|_|BAD)?.clone();
    let mut node=&page.clone();
    for _ in 0..64{
        let Ok(p)=node.get(b"Parent")else{page.remove(b"Parent");return Ok(page)};
        node=input.get_dictionary(p.as_reference().map_err(|_|BAD)?).map_err(|_|BAD)?;
        for k in ["Resources","MediaBox","CropBox","Rotate"]{
            if page.has(k.as_bytes()){continue}
            if let Ok(v)=node.get(k.as_bytes()){page.set(k,v.clone())}
        }
    }
    Err(BAD)
}
pub(super) fn add(out:&mut Document,kids:&mut Vec<Object>,parent:ObjectId,raw:&[u8],id:&str,pages:&str)->Result<()>{
    let opts=LoadOptions::with_max_decompressed_size(32<<20);
    let mut input=Document::load_mem_with_options(raw,opts).map_err(|_|BAD)?;
    if input.is_encrypted()||input.objects.len()>250_000||input.trailer.has(b"Encrypt"){return Err(BAD)}
    input.renumber_objects_with(out.max_id+1);
    let ids:Vec<_>=input.page_iter().take(100_001).collect();
    if ids.is_empty()||ids.len()>100_000{return Err(BAD)}
    let indexes=if id=="pdf-extract"{selection(pages,ids.len())?}else{(0..ids.len()).collect()};
    if kids.len()+indexes.len()>200{return Err(BAD)}
    out.max_id=out.max_id.max(input.max_id);
    let mut selected=std::collections::HashSet::new();
    for index in indexes{
        let key=ids[index];
        let mut page=inherit(&input,key)?;
        page.set("Parent",parent);
        if id=="pdf-rotate"{
            let angle=page.get(b"Rotate").ok().and_then(|v|input.dereference(v).ok())
                .and_then(|(_,v)|v.as_i64().ok()).unwrap_or(0);
            page.set("Rotate",(angle.rem_euclid(360)+90)%360);
        }
        let target=if selected.insert(key){key}else{out.new_object_id()};
        out.objects.insert(target,page.into());
        kids.push(target.into());
    }
    for (key,object) in input.objects{
        if !selected.contains(&key){out.objects.insert(key,object);}
    }
    Ok(())
}
