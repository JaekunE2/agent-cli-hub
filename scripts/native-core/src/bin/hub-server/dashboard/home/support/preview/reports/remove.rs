pub(super) fn remove(keys:&[String],id:&str)->Result<V>{
    if id.len()!=36{return Err(BAD)}
    let _lock=EDIT.lock().map_err(|_|IO)?;
    for key in keys{
        let file=open(key)?;
        let Some(mut list)=file.read().map_err(|e|e.0)?else{continue};
        let Some(i)=rows(&list).iter().position(|v|v["id"]==id)else{continue};
        let video_id=text(&list[i]["videoId"]);
        let video_id=if video_id.is_empty(){id}else{video_id}.to_owned();
        if sessions_live::busy(&video_id){return Err(CONFLICT)}
        let only=list[i]["videoOnly"]==true;
        let saved=list[i]["video"]==true;
        let report=open(id)?;
        if !only&&report.read().map_err(|e|e.0)?.is_none_or(|v|v["key"]!=*key){return Err(CONFLICT)}
        let original=list.clone();
        list.as_array_mut().ok_or(IO)?.remove(i);
        file.save(&list).map_err(|e|e.0)?;
        if let Err(err)=if only{Ok(())}else{report.remove()}{
            let revert=open(key)?;
            if revert.read().ok().flatten().as_ref()==Some(&list){revert.save(&original).map_err(|e|e.0)?}
            return Err(err.0)
        }
        memory::forget(key,id);
        if saved&&!rows(&list).iter().any(|v|video::matches(v,&video_id)){video::remove(&video_id)?}
        return Ok(json!({"ok":true}))
    }
    Err(MISSING)
}
