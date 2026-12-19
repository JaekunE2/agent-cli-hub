'use strict';
const {fork}=require('node:child_process');

// The IPC channel belongs to this Hub process, independent of the PTY host.
module.exports=function supervise(port,log) {
  let child,stopped=false,timer;
  function start(){
    if(stopped)return;
    const watcher=fork(require.resolve('./hub-restart-watch'),[String(port),String(process.pid)],{
      cwd:__dirname,execArgv:[],windowsHide:true,detached:true,silent:true,
      stdio:['ignore','ignore','ignore','ipc']
    });
    child=watcher;
    watcher.unref();
    watcher.channel?.unref();
    function lost(){
      if(child!==watcher||stopped)return;
      child=null;
      clearInterval(timer);
      log('supervisor-lost','retry=30s');
      setTimeout(start,30000).unref();
    }
    watcher.once('exit',lost);
    watcher.once('error',err=>{
      log('supervisor-error',err.code||err.name);
      if(!watcher.pid)lost();
    });
    watcher.on('message',msg=>{
      if(msg==='ready')log('supervisor-ready','watcher='+watcher.pid);
    });
    timer=setInterval(()=>{
      if(watcher.connected)watcher.send('heartbeat',()=>{});
    },15000).unref();
  }
  start();
  return ()=>{
    stopped=true;
    clearInterval(timer);
    if(child?.connected)child.send('planned',()=>{});
  };
};
