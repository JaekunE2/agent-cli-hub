use crate::{answer,viewer::Viewer,read,text_patch::Patch};
use axum::extract::ws::{Message,WebSocket};
use tokio::{sync::watch,time::{Duration,sleep}};

impl Viewer{
    pub async fn text(&self,mut socket:WebSocket,mut rx:watch::Receiver<()>,answer:bool,delta:bool){
        let mut patch=Patch::default();
        let mut first=true;
        loop{
            if !first{
                loop{
                    tokio::select!{
                        update=rx.changed()=>{if update.is_err(){return}break},
                        frame=socket.recv()=>match frame{
                            Some(Ok(Message::Ping(_)|Message::Pong(_)|Message::Text(_)))=>{},
                            _=>return,
                        }
                    }
                }
                sleep(Duration::from_millis(100)).await;
            }
            first=false;
            rx.borrow_and_update();
            let (host,id,generation)=(self.host.clone(),self.id.clone(),self.generation);
            let snapshot=tokio::task::spawn_blocking(move||{
                read::with_screen(&host,&id,if answer{80}else{0},|t|{
                    if t.generation!=generation||answer&&(t.exited.is_some()||
                        !matches!(t.agent(),"codex"|"claude")){return Err("TERMINAL_CHANGED")}
                    Ok(t.agent().to_owned())
                },|c,agent,u|{
                    let lines=&c.lines;
                    let text=if answer{
                        answer::fragment(&lines[lines.len().saturating_sub(80)..],&agent)
                    }else{
                        let screen=c.parser.as_ref().unwrap().screen();
                        screen.rows(0,u.cols.get()).collect::<Vec<_>>().join("\n").trim_end().to_owned()
                    };
                    (text,u.at,u.exit)
                })
            }).await;
            let Ok(Ok((text,at,exit)))=snapshot else{return};
            let msg=if answer{patch.answer(text,at,delta)}else{patch.preview(text,exit)};
            if let Some(msg)=msg{
                let send=socket.send(Message::Text(msg.to_string().into()));
                if !matches!(tokio::time::timeout(Duration::from_secs(5),send).await,Ok(Ok(()))){return}
            }
            if exit.is_some(){return}
        }
    }
}
