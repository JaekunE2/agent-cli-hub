use super::*;
use reqwest::{Client,Response,Url};
use std::{net::IpAddr,time::Instant};

const FAIL:&str="로컬 모델 서버의 연결과 모델 이름을 확인하세요.";
pub(super) struct Endpoint{client:Client,base:String}
impl Endpoint{
    pub fn new(raw:&str)->Result<Self>{
        let url=Url::parse(raw).map_err(|_|"config.json의 llm.url 또는 --url을 지정하세요.")?;
        let host=url.host_str().unwrap_or_default().trim_matches(['[',']']);
        let safe=match host.parse::<IpAddr>(){
            Ok(IpAddr::V4(ip))=>ip.is_private()||ip.is_loopback()||
                ip.octets()[0]==100&&(64..128).contains(&ip.octets()[1]),
            Ok(IpAddr::V6(ip))=>ip.is_loopback(),
            _=>host=="localhost",
        };
        if !safe||!matches!(url.scheme(),"http"|"https")||!url.username().is_empty()||
            url.password().is_some()||url.fragment().is_some()||url.query().is_some(){
            return Err("인증 정보가 없는 로컬 모델 서버 주소를 사용하세요.".into())
        }
        let client=Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(5)).timeout(Duration::from_secs(600)).build().map_err(|_|FAIL)?;
        Ok(Self{client,base:url.as_str().trim_end_matches('/').into()})
    }

    pub fn loopback(&self)->bool{
        Url::parse(&self.base).ok().is_some_and(|url|{
            let host=url.host_str().unwrap_or_default().trim_matches(['[',']']);
            host=="localhost"||host.parse::<IpAddr>().is_ok_and(|ip|ip.is_loopback())
        })
    }
    pub async fn send(&self,path:&str,body:Option<&V>)->Result<Response>{
        let url=format!("{}{path}",self.base);
        let start=Instant::now();
        let mut told=false;
        loop{
            let req=if let Some(value)=body{self.client.post(&url).json(value)}else{self.client.get(&url)};
            let r=req.send().await.map_err(|_|FAIL)?;
            if r.status().is_success(){return Ok(r)}
            let h=r.headers();
            if r.status().as_u16()!=503||!h.contains_key("x-llm-hold")||body.is_none(){
                return Err(format!("모델 서버 오류 HTTP {}",r.status().as_u16()))
            }
            let seconds=h.get("retry-after").and_then(|v|v.to_str().ok()?.parse::<u64>().ok())
                .filter(|s|*s>0).unwrap_or(30).clamp(5,60);
            if start.elapsed().as_secs()+seconds>10800{return Err("모델 대기 시간이 초과됐습니다.".into())}
            drop(r);
            if !told{eprintln!("[llm] 서버 측정이 끝나면 자동으로 다시 요청합니다.");told=true}
            tokio::time::sleep(Duration::from_secs(seconds)).await;
        }
    }

    pub async fn fetch(&self,path:&str,b:Option<&V>)->Result<V>{
        output::json_response(self.send(path,b).await?).await
    }
}
