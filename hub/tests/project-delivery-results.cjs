'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
async function wait(test,label){
  for(let i=0;i<150;i++){
    if(await test())return;
    await require('node:timers/promises').setTimeout(80);
  }
  a.fail('Synthetic CLI timeout: '+label);
}
(async()=>{
  const tmp=fs.mkdtempDisposableSync(path.join(require('node:os').tmpdir(),'native-launch-'));
  const dir=tmp.path,key=require('node:crypto').randomUUID();
  let h,mock;
  try{
    fs.mkdirSync(dir+'/data');
    fs.writeFileSync(dir+'/.token',key,{flag:'wx'});
    mock=await require('./project-leader-provider.cjs')(dir);
    const draft=require('./project-delivery-results-seed.cjs')(dir,mock);
    const env={PATH:dir,CCD_NATIVE_RELAY:'0',CCD_USAGE_DIR:dir,TEMP:dir,TMP:dir};
    const old=Object.keys(env).map(k=>[k,process.env[k]]);
    try{
      Object.assign(process.env,env);
      h=await require('../../scripts/native-server-fixture.cjs')(dir,key,null,null,true);
    }finally{
      for(const [k,v] of old)if(v===undefined)delete process.env[k];else process.env[k]=v;
    }
    const api=async(route,params)=>{
      const r=await h.api(route,params),v=await r.json();
      a.equal(r.status,200,v.error||route);
      return v;
    };
    const headers={'x-token':key,'content-type':'application/json'};
    const board=async()=>(await api('projects?board=demo')).projects.find(p=>p.id==='demo');
    const idle=async id=>{
      const meta={turnEndedAt:Date.now()+1,turnActive:false,status:'idle',needsInput:false};
      const r=await fetch('http://127.0.0.1:'+h.id.ptyPort+'/meta',{method:'POST',headers,body:JSON.stringify({id,meta})});
      a.equal(r.status,200);
    };
    await api('projects',{method:'POST',headers,body:JSON.stringify(draft)});
    await require('./project-delivery-results-check.cjs')({a,dir,cwd:mock.cwd,api,board,idle,wait});
  }finally{
    if(h){
      fs.writeFileSync(mock.cwd+'/mock-complete','');
      await wait(async()=>!(await(await h.api('overview')).json()).terms.some(t=>t.exited===null),'mock completion');
      await h.stop(true);
    }
    mock?.close();
    tmp.remove();
  }
  console.log('PASS automatic CLI receives two approved outputs in dependency order once, no private or unrelated output');
})().catch(e=>{console.error(e.stack.split('?t=')[0]);process.exitCode=1});
