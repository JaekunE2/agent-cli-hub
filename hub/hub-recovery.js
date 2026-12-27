'use strict';
const fs=require('node:fs'),path=require('node:path');

// Match both PID and time. Never pass observer text, process paths or error messages to clients.
function exitCode(file,pid,at,port) {
  let fd;
  try {
    fd=fs.openSync(file,'r');
    const size=fs.fstatSync(fd).size;
    const buf=Buffer.alloc(Math.min(size,65536));
    fs.readSync(fd,buf,0,buf.length,size-buf.length);
    for(const line of buf.toString().split('\n').reverse()){
      const m=line.match(/\[([^\]]+)\] \[exit-observed\] pid=(\d+) port=(\d+) watcher=\d+ code=-?\d+ hex=(0x[0-9A-F]{8}) started=(\S+)/);
      if(m && +m[2]===pid && +m[3]===port && Date.parse(m[5])<=at && Math.abs(Date.parse(m[1])-at)<60000) return m[4];
    }
  } catch {} finally { if(fd!=null)fs.closeSync(fd); }
}

module.exports=function recovery({root,port,build,log,from,now=Date.now}){
  const state={build,node:process.version};
  const [pid,at]=(from||'').split(',').map(Number);
  if(pid>0 && Number.isSafeInteger(pid) && at>0 && at<=now() && now()-at<600000){
    state.lostAt=at;
    state.priorPid=pid;
    const read=()=>{
      const code=exitCode(path.join(root,'hub-process-exit.log'),pid,at,port);
      if(code){state.exitCode=code;record();}
    };
    read();
    if(!state.exitCode)setTimeout(read,10000).unref();
  }
  function record(){
    if(state.apiAt && state.ptyAt && !state.disconnectedAt) state.readyAt ??= Math.max(state.apiAt,state.ptyAt);
    log('[recovery] pid='+process.pid+' '+JSON.stringify(state));
  }
  return {
    api(){
      if(!state.apiAt){state.apiAt=now();record();}
    },
    attached(info){
      state.ptyAt=now();
      state.ptyPid=info.pid;
      state.terminalCount=info.terms.filter(t=>t.exited===null).length;
      if(/^v[\d.]+$/.test(info.node))state.ptyNode=info.node;
      else delete state.ptyNode;
      delete state.disconnectedAt;
      record();
    },
    detached(){
      if(!state.disconnectedAt){state.disconnectedAt=now();record();}
    },
    view:()=>({...state})
  };
};
module.exports.exitCode=exitCode;
