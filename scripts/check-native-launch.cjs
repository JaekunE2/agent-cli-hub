'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'native-launch-'));
const sid=randomUUID(),key=randomUUID();
const wait=async fn=>{
  for(let i=0;i<150;i++){if(await fn())return;await new Promise(r=>setTimeout(r,60))}
  throw Error('Mock CLI timed out');
};
async function run(){
  const work=path.join(dir,'original'),sessions=dir+'/.codex/sessions';
  for(const d of [work,sessions,dir+'/data'])fs.mkdirSync(d,{recursive:true});
  fs.writeFileSync(dir+'/.token',key);
  fs.writeFileSync(sessions+'/rollout-'+sid+'.jsonl',[
    {type:'session_meta',payload:{id:sid,cwd:work}},
    {type:'response_item',payload:{type:'message',role:'user',content:[{type:'input_text',text:'mock'}]}}
  ].map(row=>JSON.stringify(row)).join('\n')+'\n');
  for(const name of ['codex','claude','agy','cursor-agent']){
    fs.writeFileSync(dir+'/'+name+'.cmd','@echo off\r\necho '+name+' %* >> %ACH_TERM_ID%.log\r\n"'+process.execPath+'" -e "setTimeout(()=>{},3600)"\r\n');
  }
  const old=process.env.PATH;
  const start=async existing=>{
    try{
      process.env.PATH=dir;
      process.env.CCD_NATIVE_RELAY='0';
      process.env.CCD_USAGE_DIR=dir+'/ai-usage';
      return await require('./native-server-fixture.cjs')(dir,key,existing,null,true);
    }finally{process.env.PATH=old}
  };
  let h=await start();
  const restart=async()=>{
    const id=h.id;
    await h.stop(false);
    h=await start(id);
    a.equal(h.id.ptyPid,id.ptyPid);
    return h;
  };
  const post=async(route,b,status=200,extra={})=>{
    const r=await h.api('term/'+route,{method:'POST',headers:{'x-token':key,'content-type':'application/json',...extra},
      body:JSON.stringify(b)});
    const t=await r.json();a.equal(r.status,status,route+' '+(t.code||t.error||r.status));return t;
  };
  const overview=async()=>(await h.api('overview')).json();
  const done=()=>wait(async()=>!(await overview()).terms.some(t=>t.exited===null));
  try{
    a.equal((await overview()).features.launchReceipts,true);
    if(process.argv.includes('--schedule-only'))return await require('./native-schedule-folder.cjs')({dir,key,h,work,wait,overview,restart});
    if(process.argv.includes('--project-only'))return await require('./native-project-launch.cjs')({dir,key,h,work,wait,overview});
    if(process.argv.includes('--binding-restart'))return await require('./native-binding-restart.cjs')({dir,key,h,work,post,wait,overview,restart});
    if(process.argv.includes('--binding-only'))return await require('./native-binding.cjs')({dir,key,h,work,post,wait,overview});
    await require('./native-cli-adapters.cjs')({h,dir,key});
    await require('./native-launch-cases.cjs')({dir,sid,work,post,wait,done});
  }finally{
    if(process.argv.includes('--schedule-only')||process.argv.includes('--project-only')||process.argv.includes('--binding-only')||process.argv.includes('--binding-restart'))
      fs.writeFileSync(path.join(work,'mock-complete'),'');
    try{await done()}finally{await h.stop(true)}
  }
}
run().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
