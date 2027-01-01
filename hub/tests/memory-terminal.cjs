'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),{randomUUID}=require('node:crypto');
const pause=require('node:timers/promises').setTimeout;
function cli(name){
  const fs=require('fs');
  process.stdin.setRawMode(true);
  process.stdin.on('data',b=>{
    fs.appendFileSync(name,b);
    if(b.includes('END-TEST'))process.exit();
  });
  fs.writeFileSync(name,'');
  setTimeout(()=>process.exit(),18000);
}
module.exports=async({dir,data,server,post},check)=>{
  const {cwd,a:sessionId}=data,id='3779783',name='sent-'+randomUUID();
  const key=fs.readFileSync(dir+'/.token','utf8');
  const r=await fetch('http://127.0.0.1:'+server.id.ptyPort+'/spawn',{method:'POST',headers:{'x-token':key},
    body:JSON.stringify({id,cmd:process.execPath,args:['-e','('+cli+')('+JSON.stringify(name)+')'],cwd,meta:{cwd,agent:'codex',sessionId,status:'idle'}})});
  a.equal(r.status,200);
  const {startedAt}=await r.json();
  const file=cwd+'/'+name,log=()=>fs.readFileSync(file,'utf8');
  for(let n=0;n<120&&!fs.existsSync(file);n++)await pause(30);
  a.ok(fs.existsSync(file));
  const send=async text=>{
    const i=log().length;
    const res=await post('term/send',{id,expectedStartedAt:startedAt,expectedSessionId:sessionId,
      deliveryId:randomUUID(),text,submit:true,immediate:true});
    a.equal(res.status,200);
    for(let n=0;n<80&&!log().slice(i).includes(text);n++)await pause(30);
    await pause(80);
    a.ok(log().slice(i).includes(text));
    return log().slice(i);
  };
  const run=async(action,body)=>{
    const r=await post('project-memory',{action,...body,cwd});
    a.equal(r.status,200);
    return r.json();
  };
  try{await check({send,run,sessionId,dir,post})}
  finally{await send('END-TEST')}
};
