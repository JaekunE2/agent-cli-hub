'use strict';
const a=require('node:assert/strict'),delay=require('node:timers/promises').setTimeout;
module.exports=async(relay,t)=>{
  const sync=()=>relay('readonly',{},200,'/api/overview','GET');
  await sync();
  const s=relay.socket(),seen=[];
  const send=(type,sockId,b)=>s.send(JSON.stringify({type,sockId,...b}));
  const receive=raw=>{
    const m=JSON.parse(raw);
    if(m.sockId?.startsWith('hook-'))seen.push(m);
  };
  s.on('message',receive);
  send('ws_open','hook-details',{role:'readonly',path:'/ws/tool-activity?termId='+t.id});
  send('ws_open','hook-signal',{role:'full',path:'/ws/hooks'});
  send('ws_open','hook-wrong',{role:'readonly',path:'/ws/tool-activity?termId=missing'});
  send('ws_open','hook-invalid',{role:'readonly',path:'/ws/tool-activity?termId=../invalid'});
  await sync();
  return async()=>{
    try{
      for(let i=0;i<50&&seen.length<5;i++)await delay(40);
      const group=id=>seen.filter(m=>m.sockId==='hook-'+id);
      a.equal(group('invalid')[0]?.code,1008);
      a.deepEqual(group('wrong'),[]);
      a.deepEqual(group('details').map(m=>JSON.parse(m.data).event.status),['start','done']);
      a.equal(group('signal').length,2);
      a.doesNotMatch(JSON.stringify(seen),/demo\.rs|private|should-never-appear|must-not-log/);
      send('ws_msg','hook-signal',{data:'unexpected',binary:false});
      await sync();
      a.equal(group('signal').at(-1).code,1008);
      console.log('PASS local mock relay hook filters, redaction and read-only subscriptions');
    }finally{
      s.off('message',receive);
      for(const id of ['details','signal','wrong'])send('ws_close','hook-'+id,{});
    }
  };
};
