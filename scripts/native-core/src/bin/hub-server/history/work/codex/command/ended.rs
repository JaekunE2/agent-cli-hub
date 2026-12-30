use super::*;
impl Turn{
    pub(super) fn completed(&mut self,item:&V,at:&V){
        let Some(c)=checks::parse(&item["command"],&V::Null,&item["cwd"])else{return};
        if let Some(status)=item["exit_code"].as_u64(){
            self.check(c,status!=0,&item["aggregated_output"],at)
        }
    }
    pub(super) fn ended(&mut self,p:&V,c:checks::Call,at:&V){
        let output=if text(&p["output"]).is_empty(){&p["aggregated_output"]}else{&p["output"]};
        let status=p["exit_code"].as_u64().or_else(||text(output).lines()
            .find_map(|s|s.strip_prefix("Process exited with code ")?.trim().parse::<u64>().ok()));
        if let Some(n)=status{
            self.check(c,n!=0,output,at)
        }else if text(output).contains("Process running with session ID"){
            self.remember(text(&p["call_id"]),Action::Check(c));
        }
    }
}
