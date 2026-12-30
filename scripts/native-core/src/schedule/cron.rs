use super::*;
use jiff::{tz::TimeZone,Timestamp};

fn number(s:&str)->Result<u64>{
    if s.is_empty()||!s.bytes().all(|b|b.is_ascii_digit()){return Err("Invalid cron field")}
    s.parse().map_err(|_|"Cron field out of range")
}
fn mask(field:&str,min:u64,max:u64)->Result<u64>{
    let mut bits=0;
    for part in field.split(','){
        let (range,step)=match part.split_once('/'){
            Some((r,n))=>(r,number(n)?),None=>(part,1)
        };
        let (lo,hi)=if range=="*"{(min,max)}
            else if let Some((a,b))=range.split_once('-'){(number(a)?,number(b)?)}
            else{let a=number(range)?;(a,if part.contains('/') {max}else{a})};
        if lo<min||hi>max||lo>hi||!(1..=9007199254740991).contains(&step){
            return Err("Cron field out of range")
        }
        for i in lo..=hi{if (i-lo)%step==0{bits|=1<<i}}
    }
    Ok(bits)
}

pub struct Cron{
    zone:TimeZone,
    m:u64,h:u64,day:u64,month:u64,week:u64,either:bool
}
impl Cron{
    pub fn parse(t:&V)->Result<Self>{
        let invalid="Expected an interval or five-field cron with an IANA time zone";
        let expr=t["expression"].as_str().ok_or(invalid)?;
        let zone=t["timeZone"].as_str().ok_or(invalid)?;
        if t["kind"]!="cron"||zone.is_empty()||expr.len()>4096{return Err(invalid)}
        let fields=expr.split_whitespace().collect::<Vec<_>>();
        let [m,h,d,b,w]=fields[..]else{return Err("Expected five cron fields")};
        let m=mask(m,0,59)?;
        let h=mask(h,0,23)?;
        let day=mask(d,1,31)?;
        let month=mask(b,1,12)?;
        let mut week=mask(w,0,7)?;
        if week&128!=0{week=(week&127)|1}
        let either=(!d.starts_with('*')||day.count_ones()!=31)&&(!w.starts_with('*')||week.count_ones()!=7);
        if zone.starts_with(['+','-']){return Err("Invalid IANA time zone")}
        let zone=TimeZone::get(zone).map_err(|_|"Invalid IANA time zone")?;
        Ok(Self{zone,m,h,day,month,week,either})
    }
}
include!("calendar.rs");
