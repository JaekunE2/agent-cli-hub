use super::*;
mod save;
impl Browser{
    pub async fn upload(&mut self,node:i64,files:&[PathBuf])->Result<()>{
        self.tab("DOM.setFileInputFiles",json!({"backendNodeId":node,"files":files})).await?;
        Ok(())
    }
    pub(super) async fn box_center(&mut self,node:i64)->Result<(f64,f64)>{
        let box_model=match self.tab("DOM.getBoxModel",json!({"backendNodeId":node})).await{
            Ok(v)=>v,
            Err(e) if e==TIME||e==ERROR=>return Err(e),
            Err(_)=>return Err("숨겨진 요소입니다."),
        };
        let rect=&box_model["model"]["border"];
        let coord=|i:usize|rect[i].as_f64().ok_or(ERROR);
        let (x0,y0,x2,y2)=(coord(0)?,coord(1)?,coord(4)?,coord(5)?);
        if (x2-x0).abs()<0.5&&(y2-y0).abs()<0.5{return Err("숨겨진 요소입니다.")}
        Ok(((x0+x2)/2.,(y0+y2)/2.))
    }
    pub async fn click(&mut self,node:i64)->Result<()>{
        if let Err(e)=self.tab("DOM.scrollIntoViewIfNeeded",json!({"backendNodeId":node})).await{
            return Err(if e==TIME||e==ERROR{e}else{"숨겨진 요소입니다."})
        }
        let (x,y)=self.box_center(node).await?;
        for ty in ["mousePressed","mouseReleased"]{
            self.tab("Input.dispatchMouseEvent",json!({"type":ty,"x":x,"y":y,"button":"left","clickCount":1})).await?;
        }
        Ok(())
    }
    async fn key(&mut self,name:&str,vk:i32,ctrl:bool)->Result<()>{
        for ty in ["rawKeyDown","keyUp"]{
            self.tab("Input.dispatchKeyEvent",json!({"type":ty,"key":name,"windowsVirtualKeyCode":vk,
                "modifiers":if ctrl{2}else{0}})).await?;
        }
        Ok(())
    }
    pub async fn fill(&mut self,node:i64,value:&str)->Result<()>{
        self.tab("DOM.focus",json!({"backendNodeId":node})).await?;
        self.key("a",65,true).await?;
        if value.is_empty(){return self.key("Backspace",8,false).await}
        self.tab("Input.insertText",json!({"text":value})).await?;
        Ok(())
    }
    pub async fn select(&mut self,field:&Control,value:&str)->Result<()>{
        let n=field.options.iter().position(|s|s==value).ok_or("선택 항목이 없습니다.")?;
        self.tab("DOM.focus",json!({"backendNodeId":field.node})).await?;
        self.key("Home",36,false).await?;
        for _ in 0..n{self.key("ArrowDown",40,false).await?}
        Ok(())
    }
}
