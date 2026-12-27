'use strict';
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {spawn}=require('node:child_process');
const {setTimeout:delay}=require('node:timers/promises');
const windowMs=600000;

function recent(value,now){
  return (value||'').split(',').map(Number).filter(t=>t>0 && t>now-windowMs);
}
function vacant(port){
  return new Promise(resolve=>{
    const socket=net.createServer();
    socket.once('error',()=>resolve(false));
    socket.listen(port,'127.0.0.1',()=>socket.close(()=>resolve(true)));
  });
}
// The detached Node watcher owns the Windows handle until the server has exited.
// A detached PowerShell process can exit before its script starts.
function observeExit(port,pid,note){
  if(process.platform!=='win32')return;
  const script=path.join(__dirname,'watch-server-exit.ps1');
  if(!fs.existsSync(script))return note('exit-observer-missing');
  const exe=path.win32.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const observer=spawn(exe,['-NoProfile','-NonInteractive','-File',script,'-ServerPid',String(pid),'-Port',String(port)],
    {windowsHide:true,stdio:'ignore'});
  observer.on('error',e=>note('exit-observer-error '+e.code));
  observer.on('exit',code=>{if(code!==0)note('exit-observer-code '+code)});
  return observer;
}
function watch(port,pid){
  const file=path.join(__dirname,'server.log');
  function note(tag){
    try{fs.appendFileSync(file,'['+new Date().toISOString()+'] [watch] pid='+pid+' '+tag+'\n');}catch{}
  }
  observeExit(port,pid,note);
  let last=Date.now(),late=false,planned=false;
  const timer=setInterval(()=>{
    if(Date.now()-last>90000&&!late){late=true;note('heartbeat-delayed');}
  },15000);
  process.on('message',msg=>{
    if(msg==='planned')planned=true;
    if(msg==='heartbeat'){
      if(late)note('heartbeat-restored');
      late=false;last=Date.now();
    }
  });
  process.once('disconnect',async()=>{
    clearInterval(timer);
    if(planned)return note('planned-stop');
    const lostAt=Date.now();
    const times=recent(process.env.CCD_RESTART_TIMES,lostAt);
    if(times.length>=3)return note('restart-limit');
    const seconds=[1,15,45][times.length];
    note('lost retry-in='+seconds+'s');
    await delay(seconds*1000);
    if(!await vacant(port))return note('port-busy');
    let log;
    try{
      log=fs.openSync(file,'a');
      const child=spawn(process.execPath,['--use-system-ca',path.join(__dirname,'server.js')],{
        cwd:__dirname,windowsHide:true,detached:true,stdio:['ignore',log,log],
        env:{...process.env,CCD_PORT:String(port),CCD_RECOVERY_FROM:pid+','+lostAt,CCD_RESTART_TIMES:[...times,Date.now()].join(',')}
      });
      child.on('error',err=>note('start-failed '+err.code));
      child.once('spawn',()=>note('restarted pid='+child.pid));
      child.unref();
    }catch(error){note('start-failed '+error.code);}
    finally{if(log!=null)fs.closeSync(log);}
  });
  process.send('ready',()=>{});
}
if(require.main===module && process.send && Number(process.argv[2])===7777)
  watch(7777,Number(process.argv[3]));
module.exports={recent,vacant,watch,observeExit};
