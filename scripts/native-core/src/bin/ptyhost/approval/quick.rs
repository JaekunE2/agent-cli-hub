use super::*;
use std::time::{Duration,Instant};

const TTL:Duration=Duration::from_secs(180);

// One ticket per prompt stamp. Polling, redraws and reconnects never extend the lease.
pub(super) struct Ticket{id:String,end:Instant,expires_at:u64}
impl Ticket{
    pub fn new(id:String)->Self{
        Self{id,end:Instant::now()+TTL,expires_at:crate::state::now()+TTL.as_millis() as u64}
    }
    pub fn accepts(&self,id:&V)->bool{Instant::now()<self.end&&id==self.id.as_str()}
    pub fn decorate(&self,row:&mut V){
        if Instant::now()<self.end{
            row["quickApprovalId"]=json!(self.id);
            row["quickApprovalExpiresAt"]=json!(self.expires_at);
        }else{
            // Keep the underlying CLI prompt accessible through its original terminal.
            row["quickApprovalExpired"]=json!(true);
        }
    }
}

#[test]
fn reconnect_preserves_the_deadline_and_expiry_requires_direct_review(){
    let mut ticket=Ticket::new("sample".into());
    let mut first=json!({});
    let mut next=json!({});
    ticket.decorate(&mut first);
    ticket.decorate(&mut next);
    assert_eq!(first,next);
    assert!(ticket.accepts(&first["quickApprovalId"]));
    assert!(!ticket.accepts(&json!("different")));
    ticket.end=Instant::now();
    assert!(!ticket.accepts(&first["quickApprovalId"]));
    let mut ended=json!({});
    ticket.decorate(&mut ended);
    assert_eq!(ended,json!({"quickApprovalExpired":true}));
}
