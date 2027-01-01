'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),path=require('node:path');
async function check(h,key,dir,work){
  const card=id=>({id,title:id,stage:"planned",writePaths:[],after:[]});
  const post=async(route,body,status=200)=>{
    const r=await h.api("projects"+route,{method:"POST",headers:{"x-token":key,"content-type":"application/json"},body:JSON.stringify(body)});
    const v=await r.json();a.equal(r.status,status,v.error);return v;
  };
  const ref='agyswap:sample@example.test';
  const get=async(route,headers={},code=200)=>{
    const r=await h.api(route,{headers:{'x-token':key,...headers}});a.equal(r.status,code);
    return r.json();
  };
  const account='projects/accounts?agent=agy';
  const ids=async()=>(await get(account)).accounts.map(row=>row.id);
  a(!((await ids()).includes(ref)));
  const quota=await get('agy/quota?force=1');
  a.equal(quota.swapAccounts.filter(v=>v.active).length,1);
  a((await ids()).includes(ref));
  a(!(await ids()).includes('agyswap:other@example.test'));
  await get(account,{'x-real-ip':'192.0.2.1'},403);
  const {project}=await post('',{name:'selected',cwd:work,agent:'agy',account:'agyswap:other@example.test',
    termIds:[],tasks:[card('a')]});
  const denied=await post('/start',{projectId:project.id,taskId:'a'},409);
  a.match(denied.error,/AGY/);
  a.deepEqual(fs.readFileSync(dir+'/swap.log','utf8').trim().split(/\r?\n/),['list','limits']);
  const state=JSON.parse(fs.readFileSync(dir+'/data/projects.json')).projects;
  a.equal(state.find(v=>v.id===project.id).account,'agyswap:other@example.test');
  console.log('project accounts: local active login, remote refusal and inactive login preserved without switching');
}
async function run(){
  const key=require('node:crypto').randomUUID();
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'native-account-check-'));
  const work=path.join(dir,'project');
  fs.mkdirSync(work);
  fs.mkdirSync(dir+'/data');
  fs.writeFileSync(dir+'/.token',key);
  fs.writeFileSync(dir+'/config.json',JSON.stringify({antigravity:true}));
  fs.writeFileSync(dir+'/agy.cmd','@echo off\r\n');
  require('./native-lifecycle-agy-service.cjs').seed(dir);
  const prev=process.env.PATH;
  let h;
  try{
    process.env.CCD_NATIVE_RELAY='0';
    process.env.CCD_USAGE_DIR=dir+'/ai-usage';
    process.env.PATH=dir;
    h=await require('./native-server-fixture.cjs')(dir,key,null,null,true);
    process.env.PATH=prev;
    await check(h,key,dir,work);
  }finally{
    process.env.PATH=prev;
    if(h)await h.stop(true);
    a.equal(path.dirname(fs.realpathSync.native(dir)),fs.realpathSync.native(require('node:os').tmpdir()));
    a.match(path.basename(dir),/^native-account-check-[a-z0-9]+$/i);
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});
  }
}
run().catch(e=>{console.error(e.message);process.exitCode=1});
