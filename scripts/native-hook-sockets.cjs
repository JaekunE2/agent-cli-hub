'use strict';
const a=require('node:assert/strict'),WS=require('../hub/node_modules/ws');
const delay=require('node:timers/promises').setTimeout;
module.exports=async(h,key,t)=>{
  const open=async(path,code=101)=>{
    const rows=[];
    const ws=new WS('ws://127.0.0.1:'+h.port+'/ws/'+path,{headers:code===101?{'x-token':key}:{}});
    const timer=setTimeout(()=>ws.close(),5000);timer.unref();
    ws.on('message',v=>rows.push(JSON.parse(v)));
    ws.on('close',()=>clearTimeout(timer));
    await new Promise((yes,no)=>{
      ws.once('open',()=>code===101?yes():no(Error('Unexpected open')));
      ws.once('error',e=>e.message.includes(String(code))?yes():no(e));
    });
    return {rows,ws};
  };
  await open('hooks',401);
  const [general,watch,other,stale]=await Promise.all(['hooks','tool-activity?termId='+t.id,
    'tool-activity?termId=absent','tool-activity?termId='+t.id+'&expectedStartedAt=1'].map(p=>open(p)));
  return async()=>{
    try{
      for(let n=0;n<80&&(watch.rows.length<2||general.rows.length<2);n++)await delay(35);
      a.deepEqual(watch.rows.map(r=>r.event.status),['start','done']);
      a.deepEqual(general.rows.map(r=>r.type),['hook-event','hook-event']);
      a.ok(general.rows.every(r=>r.termId===String(t.id)&&!r.event));
      a.equal(watch.rows[1].event.target,'demo.rs');
      a.doesNotMatch(JSON.stringify(watch.rows),/private|should-never-appear|must-not-log/);
      a.deepEqual(other.rows,[]);a.deepEqual(stale.rows,[]);
      console.log('PASS authenticated live hooks, API and reporter, generation and scope filters');
    }finally{for(const c of [general,watch,other,stale])c.ws.close()}
  };
};
