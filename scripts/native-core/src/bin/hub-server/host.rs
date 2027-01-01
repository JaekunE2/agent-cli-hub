use reqwest::{Client,redirect::Policy};
use serde_json::Value;
use std::{env,process::{Command,Stdio},io::{BufRead,BufReader},time::Duration};

mod observer;
type Error=Box<dyn std::error::Error+Send+Sync>;
pub struct Pty{
    pub pid:u32,
    pub port:u16,
    pub chat:bool,
    pub approval:bool,
    pub launch:bool,
    pub schedule_launch:bool,
    pub project:bool,
    pub lifecycle:bool,
    pub(super) client:Client,
    pub(super) models:observer::Cache,
}
impl Pty{
    pub async fn connect(port:u16,key:&str)->Result<Self,Error>{
        let exe=env::current_exe()?.with_file_name(if cfg!(windows){"ptyhost.exe"}else{"ptyhost"});
        let (pid,port)=if let Some(pid)=super::reconnect::existing(&exe,port)?{
            (pid,port)
        }else{
            let mut command=Command::new(&exe);
            #[cfg(windows)] {
                use std::os::windows::process::CommandExt;
                command.creation_flags(0x08000000);
            }
            let mut child=command.env("CCD_PTY_PORT",port.to_string()).env("CCD_REPORT_PORT","1").stdin(Stdio::null())
                .stdout(Stdio::piped()).spawn()?;
            let mut raw=String::new();
            BufReader::new(child.stdout.take().unwrap()).read_line(&mut raw)?;
            let port=raw.trim().parse::<u16>()?;
            let pid=child.id();
            std::thread::spawn(move||{let _=child.wait();});
            (pid,port)
        };
        let client=Client::builder().no_proxy().redirect(Policy::none())
            .timeout(Duration::from_secs(3)).build()?;
        let mut host=Self{client,pid,port,models:Default::default(),chat:false,approval:false,launch:false,schedule_launch:false,project:false,lifecycle:false};
        let info=host.info(key).await?;
        host.models=observer::Cache::new(&info);
        host.chat=info["chatInput"]==true;
        host.approval=info["quickApproval"]==true;
        host.lifecycle=info["lifecycle"]==true;
        host.launch=info["sessionLaunch"]==true;
        host.schedule_launch=host.launch&&host.chat&&info["scheduleLaunch"]==true;
        host.project=host.launch&&host.chat&&info["projectLaunch"]==true;
        Ok(host)
    }
    pub async fn info(&self,key:&str)->Result<Value,Error>{
        self.fetch_info(key,"").await
    }
    pub(super) async fn check_term(&self,key:&str,id:&str)->Option<Value>{
        self.fetch_info(key,&format!("?health={id}")).await.ok()
    }
    pub async fn display(&self,key:&str)->Result<(Vec<Value>,bool),Error>{
        self.scoped_display(key,false).await
    }
    pub(super) async fn display_snapshot(&self,key:&str,git:bool)->Result<(Vec<Value>,bool),Error>{
        let query=if git{"?display=1&git=1"}else{"?display=1"};
        let mut data=self.fetch_info(key,query).await?;
        let Value::Array(rows)=data["terms"].take() else{return Err("Invalid PTY response".into())};
        let rows=if data["display"]==true{rows}else{rows.iter().map(crate::term::public).collect()};
        Ok((rows,data["streamReceipts"]==true))
    }
    pub(super) async fn scoped_display(&self,key:&str,git:bool)->Result<(Vec<Value>,bool),Error>{
        let (mut rows,stream)=self.display_snapshot(key,git).await?;
        crate::history::terminal_events::collect(&mut rows);
        crate::structured::add_direct_status(&mut rows);
        crate::projects::record_terms(&rows);
        Ok((rows,stream))
    }
    pub(super) async fn folders(&self,key:&str)->Result<Vec<Value>,Error>{
        let mut data=self.fetch_info(key,"?display=1&folders=1").await?;
        let Value::Array(rows)=data["terms"].take()else{return Err("Invalid PTY response".into())};
        if data["display"]==true{return Ok(rows)}
        Ok(rows.iter().map(crate::term::public).collect())
    }
    async fn fetch_info(&self,key:&str,query:&str)->Result<Value,Error>{
        let info=self.client.get(format!("http://127.0.0.1:{}/info{query}",self.port))
            .header("x-token",key).send().await?.error_for_status()?.json::<Value>().await?;
        if info["pid"]!=self.pid||info["runtime"]!="rust"||!info["terms"].is_array(){
            return Err("PTY host changed".into())
        }
        Ok(info)
    }
    pub async fn stop(&self,key:&str)->Result<(),Error>{
        let reply=self.client.post(format!("http://127.0.0.1:{}/shutdown-if-idle",self.port))
            .header("x-token",key).json(&serde_json::json!({"expectedPid":self.pid}))
            .send().await?.error_for_status()?.json::<Value>().await?;
        if reply["ok"]!=true{return Err("PTY shutdown refused".into())}
        Ok(())
    }
}
