use super::*;
use crate::store::artifacts::{trace,content_sha256};

impl Search<'_>{
    pub(super) fn artifacts(&mut self){
        static TIME:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
            r"(?:^|\s|\[)((?:\d{1,2}:)?[0-5]?\d:[0-5]\d(?:[.,]\d{1,3})?)(?:\s|\]|$)").unwrap());
        self.partial|=self.sessions.len()>24;
        for sid in std::mem::take(&mut self.sessions).into_iter().take(24){
            if self.full(){break}
            let Some(list)=trace(&sid)else{continue};
            for file in list["items"].as_array().into_iter().flatten().take(32){
                if self.full(){return}
                let name=text(&file["name"]);
                if name.is_empty()||turns::summary(name,self.token).is_empty(){continue}
                let Some(size)=file["size"].as_u64()else{continue};
                let path=text(&file["path"]);
                let raw=if size<=262144&&matches!(text(&file["ext"]),"md"|"txt"|"csv"|"tsv"|"srt"|"vtt"){
                    let Ok(Some(raw))=files::read(Path::new(path),262144)else{continue};
                    raw
                }else{vec![]};
                let body=std::str::from_utf8(&raw).unwrap_or("");
                let Some(snippet)=self.excerpt(name,body)else{continue};
                let Some(rev)=content_sha256(&sid,path)else{self.partial=true;continue};
                if !raw.is_empty()&&digest(&raw)!=rev{continue}
                let time=TIME.captures(&snippet).map(|c|c[1].to_owned());
                self.add(&snippet,"","artifact",json!({"type":"artifact","name":name,"session":sid,
                    "at":file["mtime"],"version":rev,"time":time,"path":path,"ext":file["ext"],"kind":file["kind"]}));
            }
        }
    }
}
