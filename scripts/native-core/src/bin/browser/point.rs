impl Browser{
    pub async fn point(&mut self,x:i64,y:i64)->Result<Target>{
        let pos=self.tab("DOM.getNodeForLocation",json!({"x":x,"y":y})).await?;
        let v=self.tab("DOM.describeNode",json!({"backendNodeId":pos["backendNodeId"]})).await?;
        self.selected_node(&v["node"]).await
    }
    pub async fn parent_selector(&mut self,s:&str)->Result<String>{
        let t=self.find(s).await?;
        let tree=self.tab("DOM.getDocument",json!({"depth":-1})).await?;
        let mut trail=Vec::new();
        if !path_to(&tree["root"],t.id,&mut trail)||trail.len()<=2{return Err(ERROR)}
        trail.pop();
        let locator=trail.join(" > ");
        let parent=self.find(&locator).await?;
        let v=self.tab("DOM.describeNode",json!({"backendNodeId":parent.id})).await?;
        Ok(self.selected_node(&v["node"]).await?.selector)
    }
    async fn selected_node(&mut self,node:&V)->Result<Target>{
        let mut target=item(node,"")?;
        if !target.selector.is_empty()&&self.find(&target.selector).await.is_ok_and(|t|t.id==target.id){
            return Ok(target)
        }
        let tree=self.tab("DOM.getDocument",json!({"depth":-1})).await?;
        let mut trail=Vec::new();
        if !path_to(&tree["root"],target.id,&mut trail){return Err("이 위치를 선택할 수 없습니다.")}
        target.selector=trail.join(" > ");
        if target.selector.is_empty()||target.selector.len()>300||self.find(&target.selector).await?.id!=target.id{return Err("고유 위치를 찾을 수 없습니다.")}
        Ok(target)
    }
    pub async fn press_at(&mut self,x:i64,y:i64)->Result<()>{
        for ty in ["mousePressed","mouseReleased"]{
            self.tab("Input.dispatchMouseEvent",json!({"type":ty,"x":x,"y":y,"button":"left","clickCount":1})).await?;
        }
        Ok(())
    }
}
fn path_to(node:&V,id:i64,trail:&mut Vec<String>)->bool{
    if trail.len()>32{return false}
    if node["backendNodeId"]==id{return true}
    let Some(children)=node["children"].as_array()else{return false};
    for (i,next) in children.iter().filter(|x|x["nodeType"]==1).enumerate(){
        let tag=next["localName"].as_str().unwrap_or("");
        if tag.is_empty()||!tag.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'){continue}
        trail.push(format!("{tag}:nth-child({})",i+1));
        if path_to(next,id,trail){return true}
        trail.pop();
    }
    false
}
