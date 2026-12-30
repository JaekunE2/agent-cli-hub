#[derive(Default)]
pub(super) struct Lines{
    buf:String,plain:bool,fence:Option<String>,
}
const PREFIX:&str="[[HUB_PROGRESS|";
impl Lines{
    pub fn write(&mut self,s:&str,finish:bool,mut report:impl FnMut(&str))->String{
        let mut out=String::new();
        for part in s.split_inclusive('\n').chain(finish.then_some("")){
            let end=part.ends_with('\n')||part.is_empty();
            if self.plain{
                out.push_str(part);
                self.plain=!end;
                continue
            }
            self.buf.push_str(part);
            let line=self.buf.trim();
            let mark=line.chars().next().filter(|c|matches!(c,'`'|'~'));
            let count=mark.map_or(0,|c|line.chars().take_while(|p|*p==c).count());
            if !end&&self.buf.len()<8192&&(line.is_empty()||count>0&&count==line.len()||
                self.fence.is_none()&&(PREFIX.starts_with(line)||line.starts_with(PREFIX))){
                continue
            }
            if count>=3{
                if let Some(f)=&self.fence{
                    if line.starts_with(f)&&count==line.len(){self.fence=None}
                }else{self.fence=Some(line[..count].into())}
            }
            let tag=self.fence.is_none()&&end&&line.strip_prefix(PREFIX)
                .and_then(|r|r.split_once('|')).is_some_and(|(id,_)|id.len()==24&&id.bytes().all(|b|b.is_ascii_hexdigit()));
            if tag{report(line)}else{out.push_str(&self.buf)}
            self.buf.clear();
            self.plain=!end;
        }
        out
    }
}
#[cfg(test)]
mod tests;

