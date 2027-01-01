'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
if(process.env.HUB_STAGED_CHECK)process.env.HUB_NATIVE_DEV='0';
async function wait(test,label){
  for(let i=0;i<150;i++){
    if(await test())return;
    await delay(80);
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
    fs.copyFileSync(require.resolve('../../scripts/native-binding-cli.cjs'),dir+'/worker.cjs');
    fs.copyFileSync(require.resolve('./project-delivery-phases-gate.cjs'),dir+'/gate.cjs');
    fs.writeFileSync(dir+'/codex.cmd','@echo off\r\nif not defined ACH_TERM_ID exit /b 2\r\n"'+process.execPath+'" "%~dp0gate.cjs"\r\n');
    fs.writeFileSync(mock.cwd+'/project-test','');
    const seed={id:'demo',name:'Delivery',agent:'codex',cwd:mock.cwd,revision:1,tasks:[],termIds:[]};
    fs.writeFileSync(dir+'/data/projects.json',JSON.stringify({projects:[seed],links:{}}),{flag:'wx'});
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
    const save=body=>api('projects',{method:'POST',headers,body:JSON.stringify(body)});
    const board=async()=>(await api('projects?board=demo')).projects.find(p=>p.id===seed.id);
    await require('./project-delivery-phases-check.cjs')({a,dir,h,headers,board,save,api,wait,delay,seed,...mock});
  }finally{
    if(h){
      fs.writeFileSync(mock.cwd+'/mock-complete','');
      await wait(async()=>!(await(await h.api('overview')).json()).terms.some(t=>t.exited===null),'mock completion');
      await h.stop(true);
    }
    mock?.close();
    tmp.remove();
  }
  console.log('PASS automatic CLI: waiting, delivered, confirmed, received once after two dependencies');
})().catch(e=>{console.error(e.stack.split('?t=')[0]);process.exitCode=1});
