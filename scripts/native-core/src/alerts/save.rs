use super::*;
impl Reads{
    pub fn mark(&mut self,file:Option<&Path>,ids:&V)->io::Result<Option<Vec<String>>>{
        let ids=rows(ids);
        if ids.is_empty()||ids.len()>60||!ids.iter().all(valid){return Ok(None)}
        let mut next=self.0.clone();
        let mut fresh=vec![];
        for v in ids{
            let id=v.as_str().unwrap();
            if !self.1.contains(id)&&!fresh.iter().any(|s|s==id){fresh.push(id.to_string())}
        }
        if fresh.is_empty(){return Ok(Some(fresh))}
        next.extend_from_slice(&fresh);
        next.drain(..next.len().saturating_sub(1000));
        if let Some(path)=file{
            let parent=path.parent().ok_or(io::ErrorKind::InvalidInput)?;
            fs::create_dir_all(parent)?;
            let mut tmp=tempfile::NamedTempFile::new_in(parent)?;
            tmp.write_all(&serde_json::to_vec(&next)?)?;
            tmp.persist(path).map_err(|e|e.error)?;
        }
        *self=Self::new(next);
        Ok(Some(fresh))
    }
}
