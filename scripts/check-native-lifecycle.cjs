'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {randomUUID}=require('node:crypto'),delay=require('node:timers/promises').setTimeout;
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'native-lifecycle-'));
const key=randomUUID(),sid=randomUUID(),work=path.join(dir,'work');
async function run(){
  const {record,data}=require('./native-lifecycle-setup.cjs').seed({dir,work,sid,key});
  const recovery=process.argv.includes('--recovery')&&require('./native-lifecycle-recovery.cjs');
  if(recovery)recovery.seed(dir,work,sid);
  const usage=process.argv.includes('--usage')&&require('./native-lifecycle-usage.cjs');
  if(usage)usage.seed({dir,work,key});
  const agy=process.argv.includes('--agy')&&require('./native-lifecycle-agy.cjs');
  if(agy)agy.seed({dir,work});
  const checks=process.argv.includes('--checks');
  if(checks)process.env.GITLAB_HOST='gitlab.example.test';
  const old=process.env.PATH;
  process.env.CCD_NATIVE_RELAY='0';
  process.env.CCD_USAGE_DIR=dir+'/ai-usage';
  let h;
  try{
    process.env.PATH=dir;
    h=await require('./native-server-fixture.cjs')(dir,key,null,null,true);
  }finally{process.env.PATH=old}
  const post=async(route,b,status=200,extra={})=>{
    const r=await h.api('term/'+route,{method:'POST',headers:{'x-token':key,'content-type':'application/json',...extra},body:JSON.stringify(b)});
    const v=await r.json();a.equal(r.status,status,route+' '+(v.error||''));return v;
  };
  const pty=async(route,b,status=200)=>{
    const r=await fetch('http://127.0.0.1:'+h.id.ptyPort+'/'+route,{headers:{'x-token':key},
      ...(b?{method:'POST',body:JSON.stringify(b)}:{})});
    a.equal(r.status,status,route);return r.json();
  };
  const wait=async fn=>{
    for(let i=0;i<180;i++){if(await fn())return;await delay(60)}
    throw Error('Fixture timeout');
  };
  const terms=async()=> (await pty('info')).terms;
  try{
    if(process.argv.includes('--children'))return await require('./native-lifecycle-children.cjs')({work,h,key,pty,terms,wait,post});
    if(agy)await agy.check({dir,work,h,key,terms,wait,post});
    else if(usage)await usage.check({dir,h,key});
    else if(checks)await require('./native-lifecycle-checks.cjs')({dir,work,sid,h,key,pty,terms,wait});
    else if(process.argv.includes('--trace'))await require('./native-lifecycle-send-trace.cjs')({work,sid,h,key,post,pty,terms,wait});
    else if(recovery)await recovery.check({dir,work,sid,h,post,pty,terms,wait});
    else await require('./native-lifecycle-cases.cjs')({dir,work,sid,h,key,post,pty,terms,wait});
    a.equal(fs.readFileSync(record,'utf8'),data);
    if(!agy&&!usage&&!checks&&!process.argv.includes('--trace'))console.log(recovery?'PASS native recovery and failed wake rollback':'PASS native lifecycle, generation, queue, cleanup and same-session wake');
  }finally{
    await wait(async()=>!(await terms()).some(t=>t.exited===null));
    await h.stop(true);
  }
}
run().catch(e=>{console.error(e.stack);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
