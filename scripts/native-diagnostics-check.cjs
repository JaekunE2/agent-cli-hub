'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
module.exports=async({server,headers,dir,key,mock,png})=>{
  const call=async(data,extra={})=>{
    const res=await server.api('diagnostics/report',{method:'POST',headers:{...headers,...extra},body:JSON.stringify(data)});
    const json=await res.json();
    mock.safe(JSON.stringify(json));
    return [res.status,json];
  };
  const config=await (await server.api('chbook/config',{headers})).json();
  a.ok(config.displayName==='QA'&&new URL(config.url).hostname==='127.0.0.1');
  a.ok((await server.api('chbook/ping',{headers,method:'POST',body:'{}'})).ok);
  const img={name:'private-marker.png',mime:'image/png',dataBase64:png};
  const base={note:'QA note\nBearer fixture-secret\n.token='+key,mailDraft:true,stageChbook:true,attachments:[img]};
  for(const change of [{dataBase64:Buffer.from('not png').toString('base64')},{name:'fake.jpg'},
    {mime:'image/webp'},{dataBase64:png.slice(0,44)},{dataBase64:Buffer.alloc(5*1024*1024+1).toString('base64')}]){
    a.equal((await call({...base,attachments:[{...img,...change}]}))[0],400);
  }
  a.equal((await call(base,{'x-hub-relay-role':'full'}))[0],403);
  const [code,draft]=await call(base);
  a.equal(code,200);
  a.ok(draft.chbook.staged&&!draft.chbook.posted&&draft.mailDraft.body.includes('QA note'));
  const send={...base,publishChbook:true,sendDiscord:true,requestId:crypto.randomUUID()};
  a.equal((await call(send))[0],400);
  a.equal(mock.events.length,0);
  mock.fail='chbook';
  const [,bad]=await call({...send,confirmed:true,requestId:crypto.randomUUID()});
  a.ok(bad.chbook.staged&&!bad.chbook.posted&&bad.discord.skipped);
  a.deepEqual(mock.events.map(e=>e.kind),['chbook']);
  mock.events.length=0;mock.fail='';
  const both=await Promise.all([1,2].map(()=>call({...send,confirmed:true})));
  a.deepEqual(both.map(([s])=>s).sort(),[200,409]);
  const [,rep]=both.find(([s])=>s===200);
  a.ok(rep.ok&&rep.discord.sent&&rep.chbook.posted&&rep.chbook.staged);
  a.ok(rep.zipBytes>0&&rep.zipBytes<4*1024*1024&&rep.scrubbedCount>0&&rep.attachmentCount===1);
  a.deepEqual(mock.events.map(e=>e.kind),['chbook','discord']);
  mock.events.forEach(mock.check);
  mock.safe(fs.readFileSync(dir+'/data/diagnostics-chbook-staged.json'));
  mock.events.length=0;mock.fail='discord';
  const partial={...send,confirmed:true,requestId:crypto.randomUUID()};
  const [,failed]=await call(partial);
  a.ok(failed.chbook.posted&&!failed.discord.sent&&failed.discord.status===503);
  a.equal((await call(partial))[0],409);
  a.deepEqual(mock.events.map(e=>e.kind),['chbook','discord']);
  mock.events.length=0;mock.fail='';
  return {zipBytes:rep.zipBytes,scrubbedCount:rep.scrubbedCount,discordHits:1,chbookStaged:true,
    chbookPosted:true,duplicateBlocked:true,partialRetryBlocked:true,forgedBlocked:true};
};
