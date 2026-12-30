use super::*;
use reqwest::{Client,Url};
pub const CROSS:&str="https://api.crossref.org/works";
pub const SCHOLAR:&str="https://api.semanticscholar.org/graph/v1/paper";
pub const ARXIV:&str="https://export.arxiv.org/api/query";
pub fn endpoint(base:&str,id:&str,params:&[(&str,&str)])->Url{
    let mut url=Url::parse(base).unwrap();
    if !id.is_empty(){url.path_segments_mut().unwrap().push(id);}
    if !params.is_empty(){url.query_pairs_mut().extend_pairs(params);}
    url
}
pub trait Source {
    async fn get(&self,url:Url)->Result<V,()>;
}
impl Source for Client{
    async fn get(&self,url:Url)->Result<V,()>{
        for i in 1..=3{
            let mut delay=1500;
            if let Ok(mut res)=self.get(url.clone()).send().await{
                if res.status().as_u16()==429{delay=3000*i}
                else if res.status().as_u16()==404{return Ok(V::Null)}
                else if res.status().is_success(){
                    let mut data=vec![];
                    loop{
                        match res.chunk().await{
                            Ok(Some(bytes)) if data.len()+bytes.len()<=8*1024*1024=>data.extend(bytes),
                            Ok(Some(_))=>return Err(()),
                            Ok(None)=>{
                                if url.as_str().starts_with(ARXIV){return atom(&data)}
                                return serde_json::from_slice(&data).map_err(|_|());
                            }
                            Err(_)=>break
                        }
                    }
                }else if res.status().is_client_error(){return Err(())}
            }
            if i<3{sleep(Duration::from_millis(delay)).await;}
        }
        Err(())
    }
}
pub fn atom(data:&[u8])->Result<V,()>{
    let doc=roxmltree::Document::parse(std::str::from_utf8(data).map_err(|_|())?).map_err(|_|())?;
    let Some(e)=doc.descendants().find(|n|n.has_tag_name("entry")) else{return Ok(V::Null)};
    let field=|tag:&str|e.children().find(|n|n.has_tag_name(tag)).and_then(|n|n.text()).map(input::clean);
    if field("title").as_deref()==Some("Error"){return Err(())}
    Ok(json!({"title":field("title"),"abstract":field("summary")}))
}
