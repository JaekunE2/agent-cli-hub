use crate::gateway::Host;
use axum::{extract::{State,ws::{Message,WebSocketUpgrade}},response::Response};
use tokio::time::{timeout,sleep,Duration};

// A single change signal replaces the snapshot and raw terminal stream for list views.
pub(crate) mod turn;
pub async fn open(State(host):State<Host>,uri:axum::http::Uri,ws:WebSocketUpgrade)->Response{
    let turns=uri.query()==Some("turns=1");
    let mut events=turn::SIGNAL.subscribe();
    let mut changes=host.overview.subscribe();
    ws.max_message_size(256).on_upgrade(move|mut socket|async move{
        let mut frame=Message::Text(std::process::id().to_string().into());
        let mut seen=0;
        loop{
            if !matches!(timeout(Duration::from_secs(3),socket.send(frame)).await,Ok(Ok(()))){break}
            for probe in crate::launch::bind::pending(&host,&mut seen){
                let message=Message::Text(probe.into());
                if !matches!(timeout(Duration::from_secs(3),socket.send(message)).await,Ok(Ok(()))){return}
            }
            loop{
                tokio::select!{
                    Ok(msg)=events.recv(),if turns=>{
                        if !matches!(timeout(Duration::from_secs(3),socket.send(Message::Text(msg.into()))).await,Ok(Ok(()))){return}
                    }
                    input=socket.recv()=>match input{
                        Some(Ok(Message::Ping(_)|Message::Pong(_)))=>continue,
                        _=>return,
                    },
                    updated=changes.changed()=>if updated.is_ok(){break}else{return},
                }
            }
            sleep(Duration::from_millis(400)).await;
            changes.borrow_and_update();
            frame=Message::Text("overview".into());
        }
    })
}
