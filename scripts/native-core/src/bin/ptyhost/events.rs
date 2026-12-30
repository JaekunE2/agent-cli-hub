use crate::gateway::Host;
use serde_json::json;

fn decode(bytes:&mut Vec<u8>,flush:bool)->String{
    let mut out=String::new();
    while !bytes.is_empty(){
        match std::str::from_utf8(bytes){
            Ok(s)=>{out.push_str(s);bytes.clear();},
            Err(e)=>{
                let n=e.valid_up_to();
                out.push_str(std::str::from_utf8(&bytes[..n]).unwrap());
                if e.error_len().is_none()&&!flush{bytes.drain(..n);break}
                out.push('\u{fffd}');
                bytes.drain(..n+e.error_len().unwrap_or(bytes.len()-n));
            }
        }
    }
    out
}
impl Host{
    pub fn output(self,id:String,generation:u64)->impl FnMut(Vec<u8>)+Send+'static{
        let mut pending=Vec::new();
        move |packet|{
            let exit=packet[0]==1;
            if !exit{pending.extend_from_slice(&packet[1..])}
            let data=decode(&mut pending,exit);
            let Ok(mut s)=self.state.lock() else{return};
            let Some(t)=s.terms.get_mut(&id) else{return};
            if generation!=t.generation{return}
            if !data.is_empty(){
                t.revision+=1;
                let at=crate::state::now();
                t.output_at=at.max(t.write.min(at.saturating_add(1)).saturating_add(1));
                t.buf.push(&data);
                t.prompt.output(&data,t.meta["agent"]=="agy");
                t.changed.send_replace(());
                self.emit(&mut s,json!({"type":"data","id":id,"data":data}));
            }
            if exit{
                let code=u32::from_le_bytes(packet[1..5].try_into().unwrap());
                let t=s.terms.get_mut(&id).unwrap();
                t.process.take();
                let code=if crate::lifecycle::rolled_back(t){0}else{code};
                t.exited=Some(code);
                t.changed.send_replace(());
                if let (0,Some((sid,_)))=(code,t.hibernate.take()){
                    if !sid.is_empty(){std::sync::Arc::make_mut(&mut t.meta)["hibernation"]=json!({"sessionId":sid});}
                }
                let mut event=json!({"type":"exit","id":id,"code":code});
                if let Some(h)=t.meta.get("hibernation"){event["hibernation"]=h.clone();}
                self.emit(&mut s,event);
            }
        }
    }
}
#[test]
fn partial(){
    let mut b=vec![0xea,0xb0];
    assert_eq!(decode(&mut b,false),"");
    b.push(0x80);
    assert_eq!(decode(&mut b,false),"가");
}
