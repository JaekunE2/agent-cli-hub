use std::collections::VecDeque;
mod folder;

// JS clients bound history in UTF-16 units. Never split a Unicode scalar.
#[derive(Default)]
pub struct History{
    folder:folder::Folder,
    chunks:VecDeque<(String,usize)>,
    units:usize,
    pub end:u64,
    sizes:VecDeque<(u64,u16,u16)>,
}
impl History{
    pub fn before_resize(&mut self,cols:u16,rows:u16){
        if self.end==0||self.sizes.back().is_some_and(|s|s.0==self.end){return}
        if self.sizes.len()==256{self.sizes.pop_front();}
        self.sizes.push_back((self.end,cols,rows));
    }
    // End positions use the same UTF-16 offsets as JS String.slice.
    pub fn sizes(&self,data:&str)->Vec<(u64,u16,u16)>{
        if self.sizes.is_empty(){return vec![]}
        let start=self.end.saturating_sub(data.encode_utf16().count() as u64);
        self.sizes.iter().filter(|s|s.0>start).map(|&(end,c,r)|(end-start,c,r)).collect()
    }
    pub fn folder(&self)->Option<&str>{self.folder.hint.as_deref()}
    pub fn push(&mut self,data:&str){
        self.folder.observe(data);
        let len=data.encode_utf16().count();
        self.units+=len;
        self.end+=len as u64;
        if let Some((text,size))=self.chunks.back_mut().filter(|(text,_)|text.len()<8192){
            text.push_str(data);
            *size+=len;
        }else{
            self.chunks.push_back((data.to_owned(),len));
        }
        while let Some((_,n))=self.chunks.front(){
            if self.units-n<1_000_000{break}
            self.units-=n;
            self.chunks.pop_front();
        }
    }
    pub fn last(&self,limit:usize)->String{
        if limit==0{return String::new()}
        if let Some((text,n))=self.chunks.back(){
            if *n==limit{return text.clone()}
            if *n>limit{
                let mut remaining=limit;
                let mut start=text.len();
                for (i,ch) in text.char_indices().rev(){
                    if remaining<ch.len_utf16(){break}
                    remaining-=ch.len_utf16();
                    start=i;
                }
                return text[start..].to_owned()
            }
        }
        let mut skip=self.units.saturating_sub(limit);
        let mut out=String::with_capacity(self.units.min(limit));
        for (text,len) in &self.chunks{
            if skip>=*len{skip-=len;continue}
            let mut start=0;
            for ch in text.chars(){
                if skip==0{break}
                skip=skip.saturating_sub(ch.len_utf16());
                start+=ch.len_utf8();
            }
            out.push_str(&text[start..]);
        }
        out
    }
}
#[test]
fn replay_sizes_follow_utf16_tail(){
    let mut buf=History::default();
    buf.push("ab한😀");
    buf.before_resize(120,32);
    buf.before_resize(100,29);
    buf.push("끝");
    assert_eq!(buf.sizes(&buf.last(4)),vec![(3,120,32)]);
    assert!(buf.sizes("끝").is_empty());
}
#[test]
fn bounded(){
    let mut buf=History::default();
    for _ in 0..110{buf.push(&"가".repeat(10000))}
    assert_eq!(buf.last(1_000_000).chars().count(),1_000_000);
    buf.push("😀나");
    assert_eq!(buf.last(2),"나");
    assert_eq!(buf.last(3),"😀나");
    assert_eq!(buf.last(400_000).encode_utf16().count(),400_000);
}
