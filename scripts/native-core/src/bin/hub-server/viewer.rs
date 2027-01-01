use crate::Hub;
use axum::{extract::{State,Query,ws::{WebSocketUpgrade,Message,CloseFrame}},response::Response,http::StatusCode};
use tokio_tungstenite::{client_async,tungstenite::{client::IntoClientRequest,Message as Wire}};
use futures_util::{StreamExt,SinkExt};
use std::collections::HashMap;

pub(super) async fn connect(h:&Hub,q:&HashMap<String,String>,relay:bool)
 -> Result<tokio_tungstenite::WebSocketStream<tokio::net::TcpStream>,StatusCode>{
    if !q.contains_key("id"){return Err(StatusCode::BAD_REQUEST)}
    let mut url=reqwest::Url::parse(&format!("ws://127.0.0.1:{}/viewer",h.host.port)).unwrap();
    for key in ["id","start","preview","hidden","text","pid","answer","delta","cursor"]{
        if let Some(v)=q.get(key){url.query_pairs_mut().append_pair(key,v);}
    }
    if relay{url.query_pairs_mut().append_pair("heartbeat","1");}
    channel(h,url.as_str()).await
}
pub(super) async fn channel(h:&Hub,url:&str)
 -> Result<tokio_tungstenite::WebSocketStream<tokio::net::TcpStream>,StatusCode>{
    let mut request=url.into_client_request().map_err(|_|StatusCode::BAD_REQUEST)?;
    request.headers_mut().insert("x-token",h.auth.token.parse().map_err(|_|StatusCode::UNAUTHORIZED)?);
    let connect=async {
        let tcp=tokio::net::TcpStream::connect(("127.0.0.1",h.host.port)).await?;
        tcp.set_nodelay(true)?;
        client_async(request,tcp).await
    };
    let (host,_)=tokio::time::timeout(std::time::Duration::from_secs(3),connect)
        .await.map_err(|_|StatusCode::GATEWAY_TIMEOUT)?.map_err(|_|StatusCode::BAD_GATEWAY)?;
    Ok(host)
}
pub async fn open(State(h):State<Hub>,Query(q):Query<HashMap<String,String>>,ws:WebSocketUpgrade)
 -> Result<Response,StatusCode>{
    let mut stop=h.stop.subscribe();
    let mut host=connect(&h,&q,false).await?;
    Ok(ws.max_message_size(2_000_000).on_upgrade(move|mut client|async move{
        let limit=std::time::Duration::from_secs(5);
        loop{
            tokio::select!{
                _=stop.changed()=>break,
                input=client.recv()=>match input{
                    Some(Ok(Message::Text(s)))=>{
                        if !matches!(tokio::time::timeout(limit,host.send(Wire::text(s.as_str()))).await,Ok(Ok(()))){break}
                    }
                    Some(Ok(Message::Ping(_)|Message::Pong(_)))=>{}
                    _=>break,
                },
                event=host.next()=>match event{
                    Some(Ok(Wire::Text(s)))=>{
                        if !matches!(tokio::time::timeout(limit,client.send(Message::Text(s.as_str().into()))).await,Ok(Ok(()))){break}
                    }
                    Some(Ok(Wire::Close(Some(c))))=>{
                        let close=CloseFrame{code:c.code.into(),reason:c.reason.as_str().into()};
                        let _=tokio::time::timeout(limit,client.send(Message::Close(Some(close)))).await;
                        break
                    }
                    Some(Ok(Wire::Ping(_)|Wire::Pong(_)))=>{}
                    _=>break,
                }
            }
        }
    }))
}
