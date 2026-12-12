'use strict';
// Only reconcile an existing mirror. A snapshot is not new user activity.
module.exports=function resync(t,snap,buf,recordAttempt){
  function send(msg){
    const frame=JSON.stringify(msg);
    for(const ws of t.clients)try{ws.send(frame);}catch{t.clients.delete(ws);}
  }
  const resized=snap.cols>0&&snap.rows>0&&(snap.cols!==t.cols||snap.rows!==t.rows);
  if(resized){
    t.cols=snap.cols;t.rows=snap.rows;
    t.vt.resize(t.cols,t.rows);
    send({type:'resize',cols:t.cols,rows:t.rows,recovered:true});
  }
  if(typeof buf==='string'&&t.buf!==buf){
    const oldEnd=t.outputEnd??t.buf.length;
    const append=!resized&&buf.startsWith(t.buf);
    const data=append?buf.slice(t.buf.length):'\x1bc'+buf;
    // Advance past every old HTTP cursor if the ring buffer rolled over.
    t.outputEnd=append?oldEnd+data.length:oldEnd+1+buf.length;
    t.buf=buf;
    t.restoring=true;
    t.vt.write(data,()=>{t.restoring=false;t.restoredAt=Date.now();});
    send({type:'data',data,recovered:true});
  }
  if(snap.meta?.hibernation)t.meta.hibernation=snap.meta.hibernation;
  if(snap.exited!=null&&t.exited===null){
    t.exited=snap.exited;t.exitedAt=Date.now();
    recordAttempt(t);
    send({type:'exit',code:t.exited});
  }
};
