use super::*;
use serde::{Deserialize,Deserializer,de::{Visitor,SeqAccess,Error}};

#[derive(Deserialize)]
struct Document<'a>{
    agent:&'a str,
    id:&'a str,
    #[serde(borrow)]
    messages:&'a serde_json::value::RawValue
}

#[derive(Deserialize)]
struct Message{
    role:String,
    text:Option<String>,
    secret:Option<bool>,
    #[serde(rename="isSecret")]
    is_secret:Option<bool>
}

struct Page<'a>(&'a mut Window,usize,&'a api::Cancel);
impl<'de> Visitor<'de> for Page<'_>{
    type Value=();
    fn expecting(&self,f:&mut std::fmt::Formatter<'_>)->std::fmt::Result{
        f.write_str("structured messages")
    }
    fn visit_seq<S:SeqAccess<'de>>(self,mut seq:S)->std::result::Result<(),S::Error>{
        while let Some(message)=seq.next_element::<Message>()?{
            if self.2.stopped(){return Err(S::Error::custom("cancelled"))}
            if !matches!(message.role.as_str(),"user"|"assistant"){continue}
            if message.secret==Some(true)||message.is_secret==Some(true){
                self.0.add(self.1,&message.role,"[비공개 입력]".into());
                continue
            }
            let Some(body)=message.text else{self.0.skipped+=1;continue};
            let visible=if body.encode_utf16().count()>65536{cut(&body,65536)+"… (일부 생략)"}else{body};
            self.0.add(self.1,&message.role,visible);
        }
        Ok(())
    }
}

pub(super) fn read(out:&mut Window,raw:&[u8],id:&str,before:usize,cancel:&api::Cancel)->Result<()>{
    let doc:Document<'_>=serde_json::from_slice(raw.strip_prefix(b"\xef\xbb\xbf").unwrap_or(raw)).map_err(|_|ERROR)?;
    if doc.id!=id||doc.agent!="local"{return Err(ERROR)}
    serde_json::Deserializer::from_str(doc.messages.get())
        .deserialize_seq(Page(out,before,cancel)).map_err(|_|ERROR)
}
