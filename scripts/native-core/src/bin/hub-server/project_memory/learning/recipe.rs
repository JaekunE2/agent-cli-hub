use super::*;
mod steps;
#[cfg(test)]mod tests;
use steps::{TOPICS,ACTIONS};

#[derive(Serialize,Deserialize)]
pub(super) struct Recipe{pub topic:String,pub ops:Vec<String>}

pub(super) fn topic(input:&str)->Option<&'static str>{
    let s=format!(" {}",input.to_lowercase());
    TOPICS.iter().find(|(_,keys,_,_)|keys.iter().any(|v|s.contains(v))).map(|row|row.0)
}

impl Recipe{
    pub fn browser(ops:Vec<String>)->Self{Self{topic:"browser".into(),ops}}
    pub fn session(request:&str,answer:&str)->Option<Self>{
        let body=answer.to_lowercase();
        let reject=["중단","미완료","미해결","미검증","진행 중","진행중","실패","불가","미통과","중지","포기","제외했","완료되지","통과하지","못했","못합","하지 않았","하지 못","안 됐","보류","취소","남아 있","not ","unverified","failed","failure","pending","incomplete","could not","unable to","cancelled"];
        if reject.iter().any(|v|body.contains(v)){return None}
        if !["통과했","통과한","통과.","통과\n","검증 완료","확인했","검증했","성공했","완료했","verified","passed","resolved","completed"]
            .iter().any(|v|body.contains(v))&&!body.trim_end().ends_with("통과"){return None}
        let category=topic(request).or_else(||topic(&body))?;
        let mut ops=vec![];
        for (id,words,_) in ACTIONS{
            if let Some(at)=words.iter().filter_map(|w|body.find(w)).min(){ops.push((at,id.to_string()))}
        }
        ops.sort();
        if ops.len()<2{return None}
        Some(Self{topic:category.into(),ops:ops.into_iter().map(|(_,v)|v).collect()})
    }
    pub fn title(&self)->Option<&'static str>{
        TOPICS.iter().find(|r|r.0==self.topic).map(|r|r.2)
    }
    pub fn render(&self,id:&str,preview:bool)->Option<String>{
        let (_,_,title,focus)=TOPICS.iter().find(|r|r.0==self.topic)?;
        if self.ops.is_empty()||self.ops.len()>30{return None}
        let mut body=format!("---\nname: {id}\ndescription: {title} 작업을 반복할 때 사용하는 점검 절차\n---\n\n# {title}\n\n{focus}\n\n## 절차\n");
        for (i,key) in self.ops.iter().enumerate(){
            let step=steps::instruction(key,preview)?;
            body.push_str(&format!("{}. {step}\n",i+1));
        }
        body.push_str(if preview{"\n## 확인\n1280px와 390px에서 기대한 결과, 콘솔 오류, 가로 넘침을 각각 확인합니다.\n"}
            else{"\n## 확인\n이번 작업의 결과를 다시 검증하고 실패하거나 확인하지 못한 항목을 별도로 기록합니다.\n"});
        Some(body)
    }
}
