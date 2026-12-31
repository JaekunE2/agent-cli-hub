use super::*;
impl Plan<'_>{
    pub(super) fn scan(&mut self,key:&str)->Result<(),Error>{
        match key{
            "gpu"|"gpu-private"=>self.add(if key=="gpu"{"GPU 목록 (인증 제외)"}else{"GPU 목록 및 SSH 인증 정보"},
                "gpu-servers.json",|v|gpu::servers(v,key=="gpu-private").map_err(|_|Error::Invalid)),
            "calendar"=>self.add("일반 일정","data/calendar.json",|v|{
                let events=v["events"].as_array().ok_or(Error::Invalid)?;
                if events.iter().any(|e|!e.is_object()||!e["id"].is_string()){return Err(Error::Invalid)}
                Ok((json!({"events":events}),events.len()))
            }),
            "teams"=>self.add("Teams 비공개 일정 주소","data/secrets/ms-calendar.json",|v|{
                let url=reqwest::Url::parse(v["url"].as_str().ok_or(Error::Invalid)?).map_err(|_|Error::Invalid)?;
                if url.scheme()!="https"||!url.username().is_empty()||url.password().is_some(){return Err(Error::Invalid)}
                Ok((json!({"url":url.as_str(),"label":v["label"].as_str().unwrap_or("Teams")}),1))
            }),
            "schedules"=>self.add("예약 (일시정지)","data/schedules.json",|v|{
                let data=crate::local::schedules(v)?;
                let count=data["schedules"].as_array().ok_or(Error::Invalid)?.len();
                Ok((data,count))
            }),
            "google"=>self.google(),
            "vault"=>self.vault(),
            _=>return Err(Error::Invalid)
        }
        Ok(())
    }
}
