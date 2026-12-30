use super::*;
pub(in crate::projects::compare) struct Job{
    pub target:V,pub left:V,pub right:V,pub edits:V,pub transfer:V,pub index:usize,pub id:String
}
impl Job{
    pub fn new(target:V)->Self{
        Self{target,left:V::Null,right:V::Null,edits:V::Null,transfer:V::Null,index:0,id:String::new()}
    }
    pub fn stub(&mut self)->Checked<V>{
        self.id=key()?;
        let mut row=pick(&self.target,"label");
        row["id"]=json!(self.id);
        row["state"]=json!("running");
        if self.target["id"].is_string(){
            row["agentId"]=self.target["id"].clone();
            if self.target["cli"]!="local"{row["accountId"]=self.target["accountId"].clone()}
        }
        if !self.left.is_null(){
            if self.right.is_null(){row["repairOf"]=self.left["id"].clone()}
            else{
                let pair=json!({"base":self.left["id"],"other":self.right["id"]});
                if self.edits.is_object(){
                    row["combined"]=pair;
                    row["combined"]["files"]=self.transfer.clone();
                }else{row["refinement"]=pair}
            }
        }
        Ok(row)
    }
}
