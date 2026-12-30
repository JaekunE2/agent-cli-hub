use super::*;
impl Browser{
    pub async fn download(&mut self,node:i64,ext:&str)->Result<Vec<u8>>{
        let dir=self.profile.path().join("output");
        fs::create_dir(&dir).map_err(|_|ERROR)?;
        self.downloads.clear();
        self.call(false,"Browser.setDownloadBehavior",json!({"behavior":"allowAndName","downloadPath":dir,"eventsEnabled":true})).await?;
        self.click(node).await?;
        let id=timeout(Duration::from_secs(20),async{
            loop{
                self.call(false,"Browser.getVersion",json!({})).await?;
                let mut begin=self.downloads.iter().filter(|v|v["suggestedFilename"].is_string());
                if let Some(item)=begin.next(){
                    let name=Path::new(item["suggestedFilename"].as_str().ok_or(ERROR)?);
                    if begin.next().is_some()||!name.extension().is_some_and(|e|e.eq_ignore_ascii_case(ext)){
                        return Err("다운로드 형식과 출력 파일 확장자가 다릅니다.")
                    }
                    let id=item["guid"].as_str().ok_or(ERROR)?;
                    if id.len()!=36||!id.bytes().all(|c|c==b'-'||c.is_ascii_hexdigit()){return Err(ERROR)}
                    if let Some(event)=self.downloads.iter().find(|e|e["guid"]==id&&matches!(e["state"].as_str(),Some("completed"|"canceled"))){
                        if event["state"]!="completed"{return Err(ERROR)}
                        return Ok(id.to_owned())
                    }
                }
                sleep(Duration::from_millis(90)).await
            }
        }).await.map_err(|_|TIME)??;
        let path=dir.join(id);
        let m=path.symlink_metadata().map_err(|_|ERROR)?;
        if !m.is_file()||!(1..=134217728).contains(&m.len()){return Err(ERROR)}
        let data=fs::read(&path).map_err(|_|ERROR)?;
        if data.len() as u64!=m.len(){return Err(ERROR)}
        Ok(data)
    }
}
