use super::*;
const SECRET:&str="비밀번호와 일회용 코드를 입력할 수 없습니다.";
pub struct Target{
    pub id:i64,pub selector:String,pub editable:bool,pub sensitive:bool
}
fn item(v:&V,selector:&str)->Result<Target>{
    let attr=|key:&str|v["attributes"].as_array()?.chunks_exact(2)
        .find(|a|a[0]==key).and_then(|a|a[1].as_str());
    let attr_text=|k|attr(k).unwrap_or("").to_ascii_lowercase();
    let sensitive=matches!(attr_text("type").as_str(),"password"|"file")||
        attr_text("autocomplete").split_whitespace().any(|s|matches!(s,"one-time-code"|"current-password"|"new-password"|"cc-number"|"cc-csc"));
    let editable=matches!(v["nodeName"].as_str(),Some("INPUT"|"TEXTAREA"))||attr("contenteditable").is_some();
    if attr("disabled").is_some(){return Err("비활성 항목입니다.")}
    let mut name=selector.to_owned();
    for key in ["data-testid","id","name"]{
        let Some(value)=attr(key)else{continue};
        if value.len()>80||value.is_empty()||!value.bytes().all(|c|c.is_ascii_alphanumeric()||b"_-.".contains(&c)){continue}
        name=format!("[{key}=\"{value}\"]");break
    }
    Ok(Target{id:v["backendNodeId"].as_i64().ok_or(ERROR)?,selector:name,editable,sensitive})
}
impl Browser{
    pub async fn find(&mut self,s:&str)->Result<Target>{
        let root=self.tab("DOM.getDocument",json!({"depth":0})).await?;
        let nodes=self.tab("DOM.querySelectorAll",json!({"nodeId":root["root"]["nodeId"],
            "selector":s.strip_prefix("css=").unwrap_or(s)})).await?;
        let ids=nodes["nodeIds"].as_array().ok_or(ERROR)?;
        if ids.is_empty(){return Err("요소가 없습니다.")}
        if ids.len()!=1{return Err("같은 조건의 요소가 여러 개입니다.")}
        let v=self.tab("DOM.describeNode",json!({"nodeId":ids[0]})).await?;
        item(&v["node"],s)
    }
    pub async fn edit(&mut self,t:&Target,value:&str)->Result<()>{
        if t.sensitive{return Err(SECRET)}
        if !t.editable{return Err("입력 가능한 항목을 선택하세요.")}
        self.box_center(t.id).await?;
        self.fill(t.id,value).await
    }
}
include!("point.rs");
