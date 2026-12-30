use super::*;
pub(super) mod document;
mod gather;
pub struct Control{
    pub node:i64,pub details:V,pub options:Vec<String>,
}
pub struct View{
    pub files:Vec<Control>,pub fields:Vec<Control>,pub screen:String,
    hits:Vec<(String,i64)>
}
impl View{
    pub fn info(&self)->V{
        json!({"inputs":self.files.iter().map(|x|&x.details).collect::<Vec<_>>(),
            "fields":self.fields.iter().take(100).map(|x|&x.details).collect::<Vec<_>>(),
            "screen":self.screen.chars().take(1200).collect::<String>()})
    }
    pub fn label(&self,label:&str,n:usize)->Option<i64>{
        self.hits.iter().filter(|(name,_)|name==label).nth(n).map(|(_,id)|*id)
    }
}
impl Browser{
    pub async fn view(&mut self)->Result<View>{
        let data=self.tab("DOMSnapshot.captureSnapshot",json!({"computedStyles":["visibility"]})).await?;
        let doc=document::Doc::read(&data)?;
        gather::visible(&doc)
    }
    pub async fn ready(&mut self)->Result<View>{
        timeout(Duration::from_secs(15),async{
            let mut previous=None;
            loop{
                if let Ok(view)=self.view().await{
                    let key=(view.files.len(),view.fields.len(),view.screen.len());
                    if previous==Some(key)&&(key.0>0||key.1>0){return Ok(view)}
                    previous=Some(key);
                }
                sleep(Duration::from_millis(250)).await;
            }
        }).await.map_err(|_|TIME)?
    }
}
