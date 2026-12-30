use super::*;
pub(in super::super) struct Partial{
    id:String,offset:u64,boundary:String,cursor:Cursor,skip:bool
}
pub(in super::super) type Queue=std::collections::VecDeque<Partial>;
pub(super) fn resume(q:&mut Queue,id:&str,prior:&V,r:&mut Reader)->Option<(u64,Cursor,bool)>{
    if let Some(i)=q.iter().position(|p|p.id==id){
        let p=q.remove(i)?;
        if p.offset<=r.len()&&p.boundary==r.boundary(p.offset)?{
            return Some((p.offset,p.cursor,p.skip))
        }
    }
    if let Some(offset)=prior["offset"].as_u64().filter(|n|*n>0&&*n<=r.len()){
        if prior["boundary"]==r.boundary(offset)?{
            if let Ok(c)=serde_json::from_value(prior["cursor"].clone()){
                return Some((offset,c,false))
            }
        }
    }
    Some((0,Cursor::default(),false))
}
pub(super) fn pause(q:&mut Queue,id:&str,cursor:Cursor,offset:u64,skip:bool,r:&mut Reader)->Option<()>{
    // Four transient checkpoints suffice for a large line or an unfinished turn.
    if q.len()>=4{q.pop_front();}
    q.push_back(Partial{id:id.into(),cursor,offset,skip,boundary:r.boundary(offset)?});
    Some(())
}
