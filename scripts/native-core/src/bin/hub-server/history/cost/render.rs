use super::*;
fn short(n:u64)->String{
    if n>=1_000_000{format!("{:.1}M",n as f64/1e6)}
    else if n>=1000{format!("{}K",(n+500)/1000)}
    else{n.to_string()}
}
fn digits(n:u64)->String{
    let s=n.to_string();
    let mut out=String::new();
    for (i,c) in s.chars().enumerate(){
        if i>0&&(s.len()-i)%3==0{out.push(',')}
        out.push(c)
    }
    out
}
impl Summary{
    pub(super) fn usage(self)->V{
        let [input,output,read,write]=self.parts;
        json!({"input":input,"output":output,"cacheRead":read,"cacheWrite":write,"total":self.total})
    }
    pub(super) fn estimate(self,agent:&str)->f64{
        let rates=match agent{
            "claude"=>[3.0,15.0,0.3,3.75],"codex"=>[2.5,10.0,0.625,2.5],
            "agy"=>[1.25,5.0,0.3,1.25],_=>[2.5,10.0,0.5,2.5]
        };
        self.parts.iter().zip(rates).map(|(&n,r)|n as f64*r).sum::<f64>()/1e6
    }
    pub(super) fn today_view(self)->V{
        let mut v=self.usage();
        v["short"]=short(self.total).into();
        v
    }
    pub(super) fn view_with_today(self,agent:&str,today:Option<Summary>)->Option<V>{
        if self.total==0{return None}
        let [input,output,read,write]=self.parts;
        let pct=(100.*read as f64/input.saturating_add(read).max(1) as f64).round() as u64;
        let raw=self.estimate(agent);
        let scale=if raw>=0.1{100.}else{1000.};
        let brief=short(self.total);
        let mut label=format!("{brief} 토큰");
        if pct>0{label.push_str(&format!(" · 캐시 {pct}%"))}
        let mut detail=format!("총 {} tokens · 입력 {} · 출력 {}",digits(self.total),short(input),short(output));
        if read+write>0{detail.push_str(&format!(" · 캐시 읽기 {} ({pct}%) · 쓰기 {}",short(read),short(write)))}
        let mut v=self.usage();
        v["cacheHitPct"]=pct.into();
        v["short"]=brief.into();
        v["label"]=label.into();
        v["detail"]=detail.into();
        v["estUsd"]=json!((raw*scale).round()/scale);
        if let Some(t)=today.filter(|s|s.total>0){
            v["today"]=t.today_view();
        }
        Some(v)
    }
    #[allow(dead_code)]
    pub(super) fn view(self,agent:&str)->Option<V>{
        self.view_with_today(agent,None)
    }
}
