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
function watch(port,pid){
  const file=path.join(__dirname,'server.log');
  function note(tag){
    try{fs.appendFileSync(file,'['+new Date().toISOString()+'] [watch] pid='+pid+' '+tag+'\n');}catch{}
  }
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
    const times=recent(process.env.CCD_RESTART_TIMES,Date.now());
    if(times.length>=3)return note('restart-limit');
    const seconds=[5,15,45][times.length];
    note('lost retry-in='+seconds+'s');
    await delay(seconds*1000);
    if(!await vacant(port))return note('port-busy');
    const log=fs.openSync(file,'a');
    try{
      const child=spawn(process.execPath,['--use-system-ca',path.join(__dirname,'server.js')],{
        cwd:__dirname,windowsHide:true,detached:true,stdio:['ignore',log,log],
        env:{...process.env,CCD_PORT:String(port),CCD_RESTART_TIMES:[...times,Date.now()].join(',')}
      });
      child.on('error',err=>note('start-failed '+err.code));
      child.once('spawn',()=>note('restarted pid='+child.pid));
      child.unref();
    }finally{fs.closeSync(log);}
  });
  process.send('ready',()=>{});
}
if(require.main===module && process.send && Number(process.argv[2])===7777)
  watch(7777,Number(process.argv[3]));
module.exports={recent,vacant,watch};
