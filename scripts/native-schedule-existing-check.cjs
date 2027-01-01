'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto'),wait=require('node:timers/promises').setTimeout;
const start=require('./native-server-fixture.cjs');
async function check(){
  const root=fs.realpathSync.native(require('node:os').tmpdir());
  const cwd=fs.mkdtempSync(path.join(root,'sched-existing-')),key=randomUUID();
  const data=name=>path.join(cwd,'data',name+'.json');
  const write=(name,v)=>fs.writeFileSync(data(name),JSON.stringify(v));
  const read=name=>JSON.parse(fs.readFileSync(data(name),'utf8'));
  const ctx={cwd,write,read};
  let h;
  try{
    fs.mkdirSync(path.join(cwd,'data'));
    fs.writeFileSync(path.join(cwd,'.token'),key,{flag:'wx'});
    Object.assign(process.env,{TEMP:cwd,TMP:cwd,CCD_NATIVE_RELAY:'0'});
    const verify=require('./native-schedule-existing-output.cjs')(ctx);
    const archive=require('./native-schedule-existing-archive.cjs')(ctx);
    h=await start(cwd,key,undefined,undefined,'schedules');
    ctx.result=route=>h.api(route);
    ctx.api=async(route,method='GET',body,code=200,remote=false)=>{
      const response=await h.api(route,{method,body:JSON.stringify(body),headers:{
        'x-token':key,'content-type':'application/json',...(remote?{'x-hub-relay-internal':'1'}:{})}});
      a.equal(response.status,code,method+' '+route);
      return response.json();
    };
    // The only pending row has a completed synthetic receipt. No command is launched.
    for(let n=0;n<120&&read('schedules').runs[0].status==='running';n++)await wait(75);
    a.equal(read('schedules').runs[0].reason,'APP_FAILED');
    await require('./native-schedule-existing-fields.cjs')(ctx);
    await archive();
    await verify();
    await require('./native-schedule-existing-review.cjs')(ctx);
  }finally{
    if(h)await h.stop(true);
    a.equal(fs.realpathSync.native(cwd),cwd);
    a.equal(path.dirname(cwd),root);
    fs.rmSync(cwd,{recursive:true,force:true});
  }
}
check().catch(e=>{console.error(e);process.exitCode=1});
