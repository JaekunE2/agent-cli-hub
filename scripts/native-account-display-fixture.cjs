'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),{tmpdir}=require('node:os');

module.exports=async check=>{
  const dir=fs.mkdtempSync(path.join(tmpdir(),'native-account-display-'));
  const key=randomUUID(),alias=randomUUID(),privateId=randomUUID(),secret=randomUUID();
  const usage=dir+'/ai-usage';
  let h,relay;
  const env=process.env;
  try{
    fs.mkdirSync(dir+'/data');
    fs.mkdirSync(usage);
    fs.writeFileSync(dir+'/.token',key);
    fs.writeFileSync(dir+'/config.json',JSON.stringify({antigravity:true,vaultDir:dir+'/vault'}));
    for(const cli of ['codex','agy'])fs.writeFileSync(dir+'/'+cli+'.cmd','@echo off\r\n');
    require('./native-lifecycle-agy-service.cjs').seed(dir);
    const codex=(id,label)=>{
      const home=path.join(dir,id),authPath=path.join(home,'auth.json');
      fs.mkdirSync(home);
      fs.writeFileSync(authPath,JSON.stringify({token:secret}));
      return {type:'codex',id,label,authPath};
    };
    fs.writeFileSync(usage+'/accounts.json',JSON.stringify({accounts:[
      codex(alias,'ms'),codex(privateId,'private@example.test'),
      {type:'gemini',id:'gm',label:'Gemini API',apiKey:secret}
    ]}));
    relay=await require('./native-session-isolation-relay.cjs')(dir);
    process.env={SystemRoot:env.SystemRoot,ComSpec:env.ComSpec,PATHEXT:env.PATHEXT,
      PATH:dir,TEMP:dir,TMP:dir,CCD_NATIVE_RELAY:'1',CCD_USAGE_DIR:usage,
      HUB_NATIVE_DEV:env.HUB_NATIVE_DEV,HUB_STAGED_CHECK:env.HUB_STAGED_CHECK};
    h=await require('./native-server-fixture.cjs')(dir,key,null,null,'side');
    process.env=env;
    const local=async(route,blocked=false)=>{
      const headers={'x-token':key};
      if(blocked)headers['x-real-ip']='192.0.2.1';
      const r=await h.api(route,{headers});
      a.equal(r.status,blocked?403:200,route);
      return r.json();
    };
    const remote=(route,blocked=false)=>relay.request(blocked?'readonly':'full',{},blocked?403:200,'/api/'+route,'GET');
    await check({local,remote,alias,privateId,key,secret});
    a.deepEqual(fs.readFileSync(dir+'/swap.log','utf8').trim().split(/\r?\n/),['list','limits']);
  }finally{
    process.env=env;
    try{if(h)await h.stop(true)}finally{relay?.close()}
    a.equal(path.dirname(fs.realpathSync.native(dir)),fs.realpathSync.native(tmpdir()));
    a.match(path.basename(dir),/^native-account-display-[a-z0-9]+$/i);
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});
  }
};
