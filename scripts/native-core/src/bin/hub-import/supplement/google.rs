use super::*;
fn account(s:&str)->bool{
    s.len()<=180&&s.split_once('@').is_some_and(|(a,b)|!a.is_empty()&&!b.is_empty()&&!b.contains('@'))&&
        !s.ends_with('.')&&s.bytes().all(|c|c.is_ascii_alphanumeric()||b"._-+@".contains(&c))
}
impl Plan<'_>{
    pub(super) fn google(&mut self){
        self.add("Google 사용량 설정","data/google-benefits.json",|v|{
            let mut out=json!({});
            let map=v.as_object().ok_or(Error::Invalid)?;
            for (k,row) in map{
                if !account(k)||!row.is_object(){return Err(Error::Invalid)}
                let mut item=json!({});
                for name in ["tier","bqProject","bqTable","monthlyUsd","gflowProfile"]{
                    if let Some(value)=row.get(name){
                        if !value.is_number()&&!value.as_str().is_some_and(|s|s.len()<=256&&!s.chars().any(char::is_control)){
                            return Err(Error::Invalid)
                        }
                        item[name]=value.clone();
                    }
                }
                out[k]=item;
            }
            Ok((out,map.len()))
        });
        let dir=self.source.join("data/google-profiles");
        if matches!(plain(&dir),Ok(None)){self.report.push("Google 인증 · 원본 없음".into());return}
        if !plain(&dir).is_ok_and(|m|m.is_some_and(|m|m.is_dir())){
            self.report.push("Google 인증 · 경로 제외".into());return
        }
        let Ok(entries)=fs::read_dir(dir)else{self.report.push("Google 인증 · 읽기 실패".into());return};
        for (i,entry) in entries.take(65).enumerate(){
            if i==64{self.report.push("Google 인증 · 64개 초과분 제외".into());break}
            let Ok(e)=entry else{continue};
            let Some(key)=e.file_name().to_str().map(str::to_owned).filter(|k|account(k))else{continue};
            for (name,label) in [("colab-token.json","Colab"),("adc.json","Google ADC")]{
                self.add(label,&format!("data/google-profiles/{key}/{name}"),|v|{
                    if !v["refresh_token"].as_str().is_some_and(|s|!s.is_empty()) ||
                        name=="adc.json"&&v["type"]!="authorized_user"{return Err(Error::Invalid)}
                    Ok((v,1))
                });
            }
        }
    }
}
