'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
module.exports=async({host,api,id,settingsRevision,create,send,wait})=>{
  // This fixture stops only the private child after checking its executable,
  // argument vector, cwd and parent against the isolated server's identity.
  const name='synthetic-long.cjs',arg=require('node:crypto').randomUUID();
  const inWork=n=>path.join(create.cwd,n);
  fs.writeFileSync(inWork(name),[
    "const fs=require('node:fs');",
    "fs.writeFileSync('started',JSON.stringify({id:process.pid,parent:process.ppid,argv:process.argv}));",
    "const t=setInterval(()=>fs.appendFileSync('beats','.'),50);",
    "setTimeout(()=>{clearInterval(t);fs.writeFileSync('finished','done')},2800);"
  ].join('\n'));
  const approved=await send({command:process.execPath,args:[name,arg]});
  a.ok(approved.prompt?.localOnly);
  await api({id,action:'answer',settingsRevision,promptId:approved.prompt.id,value:'allow-once'});
  for(let n=0;n<100&&!fs.existsSync(inWork('beats'));n++)await pause(20);
  const info=JSON.parse(fs.readFileSync(inWork('started'),'utf8'));
  a.equal(info.parent,host.id.pid);
  a.ok(Number.isSafeInteger(info.id)&&info.id>0&&info.id!==process.pid&&info.id!==host.id.pid);
  a.deepEqual(info.argv,[process.execPath,inWork(name),arg]);
  await api({id,action:'stop',revision:approved.revision,settingsRevision});
  const stopped=await wait(id,row=>row.status==='stopped');
  const trace=stopped.messages.at(-1).tools;
  a.equal(trace.filter(t=>t.name==='run_command').length,1);
  a.equal(trace.at(-1).outcome,'stopped');
  const saved=await api(null,200,{id});
  a.deepEqual(saved.messages.at(-1).tools,trace);
  const beats=fs.statSync(inWork('beats')).size;
  await pause(250);
  a.equal(fs.statSync(inWork('beats')).size,beats);
  a.ok(!fs.existsSync(inWork('finished')));
};
