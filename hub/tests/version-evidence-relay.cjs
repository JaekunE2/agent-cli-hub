'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const start=require('../../scripts/native-server-fixture.cjs');
async function run(){
  const tmp=fs.mkdtempDisposableSync(path.join(require('node:os').tmpdir(),'hub-version-'));
  const dir=tmp.path,key=require('node:crypto').randomUUID();
  let server,relay;
  try{
    fs.writeFileSync(path.join(dir,'.token'),key,{flag:'wx'});
    const {sid,file,generation}=require('./version-evidence-seed.cjs')(dir);
    relay=await require('../../scripts/native-session-isolation-relay.cjs')(dir);
    Object.assign(process.env,{CCD_NATIVE_RELAY:'1',TEMP:dir,TMP:dir});
    server=await start(dir,key,null,null,'side');
    const get=async route=>(await server.api(route)).json();
    const chat='transcript?id='+sid;
    const stamp=(await get(chat)).messages[1].ts;
    const fileRes=await server.api('artifact-file?session='+sid+'&path='+encodeURIComponent(file));
    await fileRes.text();
    const check={sid,at:1,stamp,kind:'data',version:fileRes.headers.get('etag'),criteria:{expected:1},evidence:{actual:1}};
    const url='transcript/verification';
    const saved=await server.api(url,{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({...check,path:file})});
    const {run}=await saved.json();
    a.equal(run.generationRunId,generation);
    const remote=relay.request;
    const doc=await remote('full',null,200,'/api/'+chat,'GET');
    const list=await remote('full',null,200,'/api/artifacts?session='+sid+'&details=1','GET');
    const row=doc.verificationRuns[0];
    const alias=doc.messages[1].codexTurnId;
    a.match(alias,/^turn-[a-f0-9]{24}$/);
    const again=await remote('full',null,200,'/api/'+chat,'GET');
    a.equal(again.messages[1].codexTurnId,alias);
    a.equal((await get(chat)).messages[1].codexTurnId,generation);
    a.match(row.path,/^hub-file\//);
    a.equal(list.items[0].verification.id,run.id);
    const body={...check,path:row.path,previousId:run.id};
    await remote('readonly',body,403,'/api/'+url);
    const reply=await remote('full',body,200,'/api/'+url);
    a.equal(reply.run.path,row.path);
    const scan=(obj,name)=>{
      if(typeof obj==='string')a.ok(!obj.includes(generation),'exposed generation at '+name);
      else if(obj&&typeof obj==='object')for(const [k,v] of Object.entries(obj))scan(v,name+'.'+k);
    };
    scan({doc,list,reply},'remote');
    a.ok(!JSON.stringify([row,list,reply]).includes(JSON.stringify(file).slice(1,-1)));
    a.equal((await get(chat)).verificationRuns[0].generationRunId,generation);
    console.log('PASS loopback relay aliases, read-only denial and concealed generation identifiers');
  }finally{
    try{if(server)await server.stop(true)}
    finally{relay?.close();tmp.remove()}
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
