use super::*;
type Group=(String,String,String);
type Span=((i64,f64),(i64,f64));
#[derive(Default)]
pub(super) struct Stats<'a>{
    groups:Map<Group,[u64;6]>,samples:Map<String,Vec<&'a Event>>,points:Map<(String,i64),Span>
}
fn label(s:&str)->Option<&str>{(!s.is_empty()).then_some(s)}
impl<'a> Stats<'a>{
    pub fn push(&mut self,owner:String,e:&'a Event,week:bool)->Result<()>{
        if week&&!owner.is_empty(){
            self.samples.entry(owner.clone()).or_default().push(e);
            if let Some(used)=e.used{
                let p=(e.at,used);
                let span=self.points.entry((owner.clone(),e.end)).or_insert((p,p));
                if e.at<span.0.0{span.0=p}
                if e.at>span.1.0{span.1=p}
            }
        }
        let n=self.groups.entry((owner,e.model.clone(),e.effort.clone())).or_default();
        for (a,b) in n.iter_mut().zip(e.tokens){
            *a=a.checked_add(b).filter(|t|*t<=MAX).ok_or(IO)?
        }
        n[5]+=1;
        Ok(())
    }
    pub fn finish(self,w:windows::Windows,week:bool)->Result<V>{
        let mut groups=vec![];
        for ((owner,model,effort),[input,cache,write,output,reason,events]) in self.groups{
            groups.push(json!({"account":label(&owner),"model":label(&model),"effort":label(&effort),
                "input_tokens":input,"cached_input_tokens":cache,"cache_write_input_tokens":write,
                "output_tokens":output,"reasoning_output_tokens":reason,"uncached_input_tokens":input-cache,
                "total_tokens":input+output,"events":events}));
        }
        groups.sort_by_key(|g|(g["account"].as_str().unwrap_or("~").to_owned(),
            std::cmp::Reverse(g["total_tokens"].as_u64())));
        let mut out=json!({"groups":groups,"observations":[]});
        if week{
            out["periods"]=V::Array(w.latest.iter().map(|(a,end)|
                json!({"account":a,"startAt":(end-WEEK)*1000,"resetAt":end*1000})).collect());
            out["observations"]=V::Array(self.points.into_iter().filter_map(|((a,end),((start,x),(last,y)))|
                (start<last&&x<=y).then(||json!({"account":a,"reset":end,"from":x,"to":y,
                    "fromAt":start,"toAt":last,"changePoints":y-x}))).collect());
            out["estimates"]=estimate::all(self.samples,&w.observed)?;
        }
        Ok(out)
    }
}
