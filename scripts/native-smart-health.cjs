'use strict';
const a=require('node:assert/strict'),wait=require('node:timers/promises').setTimeout;
module.exports=async({host,cwd,get,key,relayUrl,hubId})=>{
  const local=async tail=>{
    const r=await host.api('smart/health?'+tail);
    a.equal(r.status,200);
    return r.json();
  };
  const first=await local('');
  a(first.ok&&first.running&&first.disk&&first.startedAt>0);
  a.equal(first.terminal,null);a.equal(first.external,null);
  const remote=async url=>{
    const r=await get('/api/smart/health?route='+encodeURIComponent(url));
    a.equal(r.status,200);
    const data=JSON.parse(r.body);
    a(!r.body.includes(key)&&!r.body.includes(cwd)&&!r.body.includes(hubId));
    return data;
  };
  const fixed=relayUrl+'/h/'+hubId+'/';
  const exact=await remote(fixed);a(exact.external&&exact.relay);
  a.equal((await remote(fixed+'wrong/')).external,false);
  const pty=(route,body)=>fetch('http://127.0.0.1:'+host.id.ptyPort+route,{
    headers:{'x-token':key},...(body?{method:'POST',body:JSON.stringify(body)}:{})
  }).then(r=>r.json());
  const id='487';
  const t=await pty('/spawn',{id,cmd:process.execPath,args:['-e','setTimeout(()=>{},1600)'],cwd,
    env:{Path:process.env.Path,SystemRoot:process.env.SystemRoot},meta:{title:'private'}});
  const info=()=>local('term='+id+'&startedAt='+t.startedAt);
  const result=await info();
  const raw=await pty('/info?health='+id);
  const stale=await local('term='+id+'&startedAt='+(t.startedAt-1));
  let r;
  for(let i=0;i<80;i++){
    r=await info();
    if(r.terminal==='exited')break;
    await wait(50);
  }
  a.equal(result.terminal,'alive');a.equal(stale.terminal,null);a.equal(r.terminal,'exited');
  a.deepEqual(Object.keys(raw.terms[0]).sort(),['exited','id','startedAt']);
  console.log('PASS SMART health local, exact relay address, terminal lifecycle, stale identity and minimal data');
};
