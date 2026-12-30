use super::*;
use chrono::{Datelike,TimeZone,Months};
pub async fn usage(s:&App,a:&V)->Result<V>{
    let key=text(&a["adminKey"]);
    if key.is_empty(){return Err("Admin key required".into())}
    let today=Utc::now();
    let start=Utc.with_ymd_and_hms(today.year(),today.month(),1,0,0,0).single().ok_or("invalid month")?;
    let next=(start+Months::new(1)).to_rfc3339_opts(SecondsFormat::Millis,true);
    let mut page=String::new();
    let mut sum=0.;
    let mut currency=String::new();
    for _ in 0..20{
        let mut req=s.http.get("https://api.openai.com/v1/organization/costs").bearer_auth(key)
            .query(&[("start_time",start.timestamp().to_string()),("bucket_width","1d".into()),("limit","180".into())]);
        if !page.is_empty(){req=req.query(&[("page",&page)])}
        let data=get(req).await?;
        for bucket in rows(&data["data"]){
            for item in rows(&bucket["results"]){
                let amount=&item["amount"];
                let unit=amount["currency"].as_str().unwrap_or("usd");
                if !currency.is_empty()&&currency!=unit{return Err("mixed currencies".into())}
                currency=unit.to_owned();
                sum+=num(&amount["value"]).ok_or("invalid cost")?;
            }
        }
        if data["has_more"]!=true{
            if currency.is_empty(){currency="usd".into()}
            return Ok(meters::api::cost(sum,&currency,num(&a["monthlyBudget"]).filter(|&n|n>0.),next,s.en))
        }
        page=text(&data["next_page"]).into();
        if page.is_empty(){break}
    }
    Err("incomplete monthly costs".into())
}
