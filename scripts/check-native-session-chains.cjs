'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const delay=require('node:timers/promises').setTimeout;
async function run({dir,work,sub,post,h,key}){
  async function request(b,status=200,del=''){
    const r=await h.api('chains'+del,{method:del?'DELETE':b?'POST':'GET',body:b&&JSON.stringify(b),
      headers:{'x-token':key,'content-type':'application/json'}});
    const v=await r.json();a.equal(r.status,status,v.error||r.status);return v;
  }
  const [s,t]=await Promise.all([post({cwd:work}),post({cwd:sub})]);
  const base={sourceTermId:s.id,targetMode:'existing',targetTermId:t.id,promptTemplate:'NEXT {{lastReply}}'};
  const {chains:[old]}=await request();
  a.ok(old.lastError&&!old.proof);
  await request({...base,targetTermId:s.id},400);
  const {chain:c}=await request(base);
  a.ok(!c.proof);
  await request(null,200,'?id='+c.id+'&mode=cancel');
  const {chain}=await request(base);
  const records=async()=> (await request()).chains;
  const current=async()=> (await records()).find(row=>row.id===chain.id);
  a.equal((await current()).state,'waiting');
  await require('./native-session-chain-answer.cjs')({s,t,h,dir,work,sub,current,request,key,base});
  const rows=await records();
  a.equal(rows.find(v=>v.id===old.id).state,'waiting');
  a.equal(rows.find(v=>v.id===c.id).state,'cancelled');
  await request(null,200,'?id='+c.id+'&mode=remove');a.ok(!(await records()).some(v=>v.id===c.id));
  console.log('PASS session chain claim, cancellation, stale proof, final answer, redaction and isolated PTY delivery');
}
run.seed=({dir})=>{
  fs.mkdirSync(path.join(dir,'.claude/projects/temp'),{recursive:true});
  fs.writeFileSync(path.join(dir,'data/session-chains.json'),JSON.stringify([{
    id:'legacy',state:'waiting',createdAt:1,promptTemplate:'legacy',targetMode:'existing'}]));
  fs.writeFileSync(dir+'/stub.cjs',String.raw`const fs=require('node:fs');
    process.stdin.setRawMode(true);
    process.stdin.on('data',b=>fs.appendFileSync('sent',b));
    console.log('> ');
    setTimeout(()=>process.exit(),11000);`);
  fs.writeFileSync(dir+'/claude.cmd','@echo off\r\n"'+process.execPath+'" "'+dir+'\\stub.cjs"\r\n');
};
require('./check-native-session-isolation.cjs')(run);
