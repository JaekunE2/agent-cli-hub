use super::{reader::Reader,Source,parse::Info};
use std::{path::PathBuf,time::SystemTime,sync::{Arc,Mutex},collections::VecDeque};
type Shared=Arc<Mutex<Index>>;
static RECENT:Mutex<VecDeque<(PathBuf,Shared)>>=Mutex::new(VecDeque::new());
// Never build or wait on a transcript index to decorate a list.
pub(super) fn model(src:&Source,size:u64)->Option<super::model::Hint>{
    let shared=RECENT.try_lock().ok()?.iter().find(|(path,_)|path==&src.path)?.1.clone();
    let index=shared.try_lock().ok()?;
    if index.stamp!=Some(src.mtime)||index.size!=size||!index.complete()
        ||index.info.declared_id.as_ref().is_some_and(|id|id!=&src.id){return None}
    index.info.model.clone()
}
pub fn get(src:&Source)->Option<Shared>{
    let mut cache=RECENT.lock().ok()?;
    let item=cache.iter().position(|(path,_)|path==&src.path)
        .and_then(|i|cache.remove(i)).unwrap_or_else(||(src.path.clone(),Shared::default()));
    let index=item.1.clone();
    cache.push_back(item);
    if cache.len()>8{cache.pop_front();}
    Some(index)
}
#[derive(Default)]
pub struct Index{
    pub info:Info,pub positions:Vec<u64>,
    pub turns:std::collections::BTreeMap<usize,crate::dashboard::home::codex::tokens::Turn>,
    pub questions:VecDeque<super::extras::Question>,
    stamp:Option<SystemTime>,created:Option<SystemTime>,size:u64,committed:u64,boundary:String,
}
impl Index{
    pub(super) fn complete(&self)->bool{self.size==self.committed}
    pub fn refresh(&mut self,src:&Source)->Option<(Reader,SystemTime,Option<SystemTime>)>{
        let mut reader=Reader::open(src)?;
        let m=super::files::plain(&src.path)?;
        if m.len()!=reader.len(){return None}
        let stamp=m.modified().ok()?;
        let created=m.created().ok();
        let changed=self.stamp!=Some(stamp)||self.size!=reader.len()||self.created!=created;
        self.sync(&mut reader,stamp,created,&src.id)?;
        if changed{
            super::cost::remember(src,self.info.usage.as_deref());
            super::extras::native_activity::remember(src,self.info.activity.as_deref());
        }
        Some((reader,stamp,created))
    }
    fn sync(&mut self,reader:&mut Reader,stamp:SystemTime,created:Option<SystemTime>,sid:&str)->Option<()>{
        if self.created==created&&self.stamp==Some(stamp)&&self.size==reader.len(){return Some(())}
        if self.created!=created||self.size>=reader.len()||self.stamp.is_none_or(|t|stamp<t)
            ||reader.boundary(self.size)?!=self.boundary{
            *self=Self::default()
        }
        if self.positions.last()==Some(&self.committed){
            self.positions.pop();
            if self.questions.back().is_some_and(|v|v.gi==self.positions.len()){self.questions.pop_back();}
        }
        self.info.activity.get_or_insert_with(||super::extras::Activity::for_session(sid));
        self.info.usage.get_or_insert_with(Default::default);
        self.info.work.get_or_insert_with(Default::default).changes.bind(sid);
        reader.seek(self.committed)?;
        self.stamp=None;
        self.created=created;
        while reader.pos()<reader.len(){
            let (pos,complete,msg)=reader.next(&mut self.info)?;
            if complete{
                let index=msg.is_some().then_some(self.positions.len());
                if let Some((i,turn))=self.info.usage.as_mut()?.weekly.answer(index){
                    if self.turns.len()>=4096{self.turns.pop_first();}
                    self.turns.insert(i,turn);
                }
            }
            if let Some(row)=msg{
                if self.positions.len()>=1_000_000{return None}
                if let Some(q)=super::extras::Question::new(self.positions.len(),&row){
                    if self.questions.len()>=2000{self.questions.pop_front();}
                    self.questions.push_back(q);
                }
                self.positions.push(pos)
            }
            if complete{self.committed=reader.pos()}
        }
        self.boundary=reader.boundary(reader.len())?;
        self.size=reader.len();
        self.stamp=Some(stamp);
        Some(())
    }
}
#[test]
fn only_append_is_read(){
    use std::{fs::OpenOptions,io::Write};
    let dir=tempfile::tempdir().unwrap();
    let src=Source{id:String::new(),path:dir.path().join("s"),root:dir.path().into(),agent:"claude",mtime:SystemTime::now()};
    let mut f=OpenOptions::new().append(true).create(true).open(&src.path).unwrap();
    let mut index=Index::default();
    let mut check=|count,same|{
        let mut reader=Reader::open(&src).unwrap();
        index.sync(&mut reader,src.mtime,None,&src.id).unwrap();
        assert_eq!(index.positions.len(),count);
        if same{assert_eq!(reader.pos(),0)}
    };
    let row=b"{\"type\":\"user\",\"message\":{\"content\":\"ok\"}}\n";
    f.write_all(row).unwrap(); check(1,false);check(1,true);
    f.write_all(&row[..9]).unwrap();check(1,false);
    f.write_all(&row[9..]).unwrap();check(2,false);
}
