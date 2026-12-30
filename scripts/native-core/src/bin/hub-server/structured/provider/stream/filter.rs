const CHANNEL:&str="<|start|>assistant<|channel|>";
const FINAL:&str="<|start|>assistant<|channel|>final<|message|>";
const HIDDEN:&[(&str,&str)]=&[
    ("<|start|>assistant<|channel|>analysis",FINAL),
    ("<|start|>assistant<|channel|>commentary",FINAL),
    ("<think>","</think>"),("<analysis>","</analysis>"),
];

#[derive(Default)]
pub struct Filter{
    pending:String,
    until:Option<&'static str>,
    visible:bool,
}
impl Filter{
    pub fn hidden(&self)->bool{self.until.is_some()}
    pub fn accept(&mut self,chunk:&str)->String{
        if self.visible{return chunk.to_owned()}
        self.pending.push_str(chunk);
        loop{
            if let Some(delim)=self.until{
                if let Some((_,after))=self.pending.split_once(delim){
                    self.pending=after.to_owned();
                    self.until=None;
                }else{
                    // Keep only the suffix that might close a split model channel marker.
                    let len=(1..delim.len()).rev().find(|&n|self.pending.ends_with(&delim[..n])).unwrap_or(0);
                    self.pending.drain(..self.pending.len()-len);
                    break
                }
            }
            let head=self.pending.trim_start();
            if head.is_empty(){self.pending.clear();break}
            if let Some(after)=head.strip_prefix(FINAL){
                self.pending=after.to_owned();
                continue
            }
            if let Some((_,until))=HIDDEN.iter().find(|(marker,_)|head.starts_with(marker)){
                self.until=Some(until);
                continue
            }
            if FINAL.starts_with(head)||HIDDEN.iter().any(|(marker,_)|marker.starts_with(head)){break}
            if head.starts_with(CHANNEL){self.until=Some(FINAL);continue}
            self.visible=true;
            return std::mem::take(&mut self.pending)
        }
        String::new()
    }
}
#[test]
fn handles_split_channels(){
    for prefix in ["<think>","<analysis>","<|start|>assistant<|channel|>analysis","<|start|>assistant<|channel|>commentary"]{
        let end=HIDDEN.iter().find(|(s,_)|*s==prefix).unwrap().1;
        let raw=format!("{prefix}hidden{end}한글🚀");
        let mut f=Filter::default();
        let out:String=raw.chars().map(|ch|f.accept(&ch.to_string())).collect();
        assert_eq!(out,"한글🚀");
    }
}
