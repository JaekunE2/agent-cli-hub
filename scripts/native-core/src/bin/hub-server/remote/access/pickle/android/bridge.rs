use super::*;
mod read;
mod web;
mod write;
const FAILED:Error=(Code::BAD_GATEWAY,"등록 기기의 브리지 연결과 권한을 확인하세요.");
pub(super) struct Bridge{
    pub d:Device,
    pub remote:bool,
    client:reqwest::Client
}
impl Bridge{
    pub(super) fn open(d:Device,remote:bool)->Result<Self>{
        let mut b=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
            .connect_timeout(Duration::from_secs(4)).timeout(Duration::from_secs(20));
        if let Some(addr)=d.socks{
            b=b.proxy(reqwest::Proxy::http(format!("socks5://{addr}")).map_err(|_|INVALID)?)
        }
        Ok(Self{d,remote,client:b.build().map_err(|_|FAILED)?})
    }
    fn req(&self,op:&str,m:Method)->Result<reqwest::RequestBuilder>{
        let fresh=config::get(&self.d.id,self.remote)?;
        if self.d.stamp!=fresh.stamp{return Err(DENY)}
        let mut r=self.client.request(m,format!("http://{}/api/{op}",self.d.addr));
        if !self.d.key.is_empty(){
            let mut key=self.d.key.parse::<axum::http::HeaderValue>().map_err(|_|DENY)?;
            key.set_sensitive(true);r=r.header("x-agent-token",key);
        }
        Ok(r)
    }
    async fn bytes(&self,b:reqwest::RequestBuilder)->Result<Vec<u8>>{
        let mut r=b.send().await.map_err(|_|FAILED)?;
        if r.status().as_u16()==409{return Err(BUSY)}
        if !r.status().is_success(){return Err(FAILED)}
        let mut data=vec![];
        while let Some(part)=r.chunk().await.map_err(|_|FAILED)?{
            if data.len()+part.len()>8<<20{return Err(FAILED)}
            data.extend_from_slice(&part)
        }
        if !self.d.key.is_empty()&&data.windows(self.d.key.len()).any(|s|s==self.d.key.as_bytes()){return Err(DENY)}
        Ok(data)
    }
    async fn get(&self,op:&str)->Result<V>{
        let bytes=self.bytes(self.req(op,Method::GET)?).await?;
        serde_json::from_slice(&bytes).map_err(|_|FAILED)
    }
}
