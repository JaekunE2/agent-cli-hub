use super::*;
mod load;
pub(super) use load::scoped;
mod misses;
#[cfg(windows)] mod cache;
const MAX:usize=32*1024*1024;
#[derive(Default)]
struct Cache {docs:HashMap<String,Doc>,bytes:usize,misses:misses::Misses}
static CACHE:LazyLock<Mutex<Cache>>=LazyLock::new(Mutex::default);
type Stamp=(SystemTime,SystemTime,u64);
#[derive(Default)]
pub struct Doc {
    pub info:Info,pub agent:String,pub mtime:u64,pub count:usize,pub items:VecDeque<Item>,
    bytes:usize,stamp:Option<Stamp>,path:PathBuf,access:u64,offset:u64,boundary:String,
    pub(super) complete:bool,pub(super) truncated:bool,restored:bool,
}
#[derive(Clone,serde::Serialize,serde::Deserialize)]
pub struct Item{pub i:usize,pub user:bool,pub ts:u64,pub body:String}

impl Cache {
    fn insert(&mut self,id:&str,doc:Doc){
        self.bytes+=doc.bytes;
        self.docs.insert(id.into(),doc);
        while self.bytes>MAX || self.docs.len()>1200 {
            let Some((old,_))=self.docs.iter().min_by_key(|(_,v)|v.access)else{break};
            let key=old.clone();
            if let Some(removed)=self.docs.remove(&key){self.bytes-=removed.bytes}
        }
    }
}

pub(super) struct Page{
    pub hits:Vec<V>,pub done:usize,pub offset:u64,pub truncated:bool,pub skipped:usize,pub reused:usize
}
pub(super) fn query(list:&[Option<Source>],rules:&policy::Policy,f:&Filter,token:&str,at:Instant,
    start:usize,amount:usize)->Result<Page>{
    let mut cache=CACHE.lock().map_err(|_| IO)?;
    let mut page=Page{hits:vec![],done:start.min(list.len()),offset:0,truncated:false,skipped:0,reused:0};
    let scope=cache.misses.scope(f);
    let end=at+Duration::from_millis(170);
    for src in list.iter().skip(start).take(amount) {
        if page.done>start&&Instant::now()>=end{break}
        let Some(src)=src else{page.done+=1;continue};
        let Some(stamp)=load::stamp(src)else{page.done+=1;page.skipped+=1;continue};
        let key=misses::key(&scope,src,stamp,rules);
        if key.as_ref().is_some_and(|k|cache.misses.contains(k)){
            page.done+=1;page.reused+=1;continue
        }
        let mut doc=cache.docs.remove(&src.id).unwrap_or_default();
        cache.bytes-=doc.bytes;
        let old=doc.stamp;
        if load::refresh(&mut doc,src,token,end,stamp).is_none(){
            page.done+=1;page.skipped+=1;continue
        }
        if old.is_none()&&doc.restored{page.reused+=1}
        doc.access=now();
        if let Some(row)=select::hit(&doc,&src.id,rules,f,token){page.hits.push(row)}
        else if doc.complete&&!doc.truncated{if let Some(k)=key{cache.misses.add(k)}}
        let complete=doc.complete;
        if complete{page.done+=1}else{page.offset=doc.offset}
        page.truncated|=doc.truncated;
        cache.insert(&src.id,doc);
        if !complete||page.hits.len()>=60{break}
    }
    if page.done>=list.len()||page.done>=64{cache.misses.save()}
    Ok(page)
}

