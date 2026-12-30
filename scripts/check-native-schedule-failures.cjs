'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
require('./native-schedule-terminal.cjs')(async({post,pty,buf,restart,until,cwd})=>{
  const file=path.join(cwd,'data/schedules.json');
  const read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
  const spec={name:'parent',target:{sessionId:'sample'},trigger:{kind:'interval',everyMinutes:5},prompt:'parent'};
  const {item}=await (await post('',spec)).json();
  const child={...spec,name:'failure',activate:true,trigger:{kind:'event',event:'failed',target:item.id}};
  assert.equal((await post('',child)).status,400);
  assert.equal((await post('',{...child,prompt:'report failure'})).status,201);
  const stamp=new Date().toISOString();
  const failed=reason=>({id:randomUUID(),scheduleId:item.id,status:'failed',reason,
    slotAt:stamp,createdAt:stamp,finishedAt:stamp,scheduleRevision:1,trigger:'manual'});
  const real=failed('COMMAND_FAILED');
  await restart(()=>{
    const data=read();
    data.runs=[real,failed('TIMEOUT'),failed('APP_INTERRUPTED'),failed('VERIFICATION_UNCONFIRMED'),
      {...failed('COMMAND_FAILED'),retryOf:randomUUID()}];
    data.seq++;
    fs.writeFileSync(file,JSON.stringify(data));
  });
  await until(async()=> (await buf()).includes('received'));
  assert.equal(read().runs[0].parentRunId,real.id);
  await pty('/meta',{meta:{turnEndedAt:Date.now()}});
  await until(()=>read().runs[0].status==='succeeded');
  await restart();
  assert.equal(read().runs.length,6);
  assert.equal((await buf()).match(/received/g).length,1);
  console.log('PASS failed parent, timeout and retry exclusions, duplicate prevention');
}).catch(e=>{console.error(e);process.exitCode=1});
