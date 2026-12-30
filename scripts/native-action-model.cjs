'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({api,app,dir,run,done,write,pause})=>{
  const replies=[];
  const server=require('node:http').createServer(async(q,r)=>{
    let text='';
    for await(const chunk of q)text+=chunk;
    const data=JSON.parse(text);
    replies.push([q.url,data.model,data.messages[0].content]);
    if(data.messages[0].content==='wait')return;
    r.end(JSON.stringify({choices:[{message:{content:'result ok'}}]}));
  });
  await new Promise(res=>server.listen(0,'127.0.0.1',res));
  const file=dir+'/data/local-llm-servers.json';
  const url='http://127.0.0.1:'+server.address().port+'/v1';
  fs.writeFileSync(file,JSON.stringify([{url,protocol:'openai',id:'demo',models:['test']}]));
  const local={kind:'local',serverId:'demo',model:'test',prompt:'wait'};
  app.actions=[{...local,id:'model',prompt:'test input'},{...local,id:'hold'},
    {...local,id:'timer',timeoutSec:0.14},{...local,id:'bad',model:'unavailable'}];
  write();
  try{
    const answer=await done(await run('model'));
    a.equal(answer.status,'ok');a.equal(answer.stdout,'result ok');
    a.deepEqual(replies,[['/v1/chat/completions','test','test input']]);
    a.equal((await done(await run('bad'))).status,'error');
    a.equal(replies.length,1);
    const hold=await run('hold');
    try{
      for(let i=0;i<100&&replies.length<2;i++)await pause(20);
      a.equal(replies.length,2);
      await api('/run',{actionId:'model'},409);
      await api('/cancel?runId=stale',{},409);
      await api('/cancel',{},403,{'x-hub-relay-role':'full'});
      a.equal((await api()).app.activeRunId,hold.runId);
    }finally{
      a.equal((await api('/cancel?runId='+hold.runId,{})).wasRunning,true);
      const result=await done(hold);
      a.equal(result.status,'cancelled');a.equal(result.reason,'CANCELLED');
    }
    a.equal((await done(await run('timer'))).reason,'TIMEOUT');
    console.log('PASS mock model, rejected overlap, stale cancellation, real cancellation and timeout');
  }finally{server.close();server.closeAllConnections();fs.rmSync(file,{force:true})}
};
