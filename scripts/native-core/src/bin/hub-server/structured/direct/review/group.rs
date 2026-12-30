use super::*;
struct Batch{
    binding:V,question:String,count:u64,started:u64,running:u64,rows:Vec<V>,expired:bool,cancel:Option<tokio::sync::oneshot::Sender<()>>,
}
static GROUPS:LazyLock<Mutex<HashMap<String,Batch>>>=LazyLock::new(Mutex::default);

pub(super) fn register(h:&Hub,b:&V,question:&str,id:&str,count:u64)->Result<String>{
    let key=json!([b,id]).to_string();
    let mut groups=GROUPS.lock().map_err(|_|IO)?;
    if groups.len()>=32&&!groups.contains_key(&key){return Err(CONFLICT)}
    let group=groups.entry(key.clone()).or_insert_with(||{
        Batch{binding:b.clone(),question:question.to_owned(),count,started:0,running:0,rows:vec![],expired:false,cancel:None}
    });
    if group.expired || group.count!=count || group.started>=count || group.question!=question{
        return Err(CONFLICT)
    }
    group.started+=1;
    group.running+=1;
    if group.started==1{
        let h=h.clone();
        let key=key.clone();
        let (tx,rx)=tokio::sync::oneshot::channel();
        group.cancel=Some(tx);
        tokio::spawn(async move{
            if tokio::time::timeout(Duration::from_secs(30),rx).await.is_err(){
                settle(h,key,None).await;
            }
        });
    }
    Ok(key)
}
// A missing provider can time out. An accepted provider must finish before dispatch.
pub(super) async fn settle(h:Hub,key:String,result:Option<Option<V>>){
    let ready={
        let Ok(mut groups)=GROUPS.lock()else{return};
        let Some(group)=groups.get_mut(&key)else{return};
        if let Some(row)=result{
            group.running=group.running.saturating_sub(1);
            group.rows.extend(row);
        }else{group.expired=true}
        if group.running!=0||(!group.expired&&group.started<group.count){return}
        groups.remove(&key)
    };
    if let Some(batch)=ready{
        drop(batch.cancel);
        deliver::finish(h,batch.binding,batch.question,batch.rows).await
    }
}
