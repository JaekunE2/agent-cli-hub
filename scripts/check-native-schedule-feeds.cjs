'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
require('./native-schedule-terminal.cjs')(async({post,port,pty,buf,until,cwd})=>{
  const spec=event=>({name:event,prompt:'inspect',target:{sessionId:'sample'},activate:true,
    trigger:{kind:'event',event}});
  const save=(name,data)=>fs.writeFileSync(path.join(cwd,name),JSON.stringify(data));
  const read=()=>JSON.parse(fs.readFileSync(path.join(cwd,'data/schedules.json'),'utf8'));
  const done=async n=>{
    await until(async()=> (await buf()).match(/received/g)?.length===n);
    await pty('/meta',{meta:{turnEndedAt:Date.now()}});
    await until(()=>read().runs[0]?.status==='succeeded');
  };
  const gpu='gpu-queue-'+port+'.json';
  const ticket={status:'released',exitCode:0,id:'g1-abcd',endedAt:100};
  save(gpu,{tickets:[ticket]});
  assert.equal((await post('',spec('gpu'))).status,201);
  save(gpu,{tickets:[ticket,{...ticket,id:'failed',exitCode:1},{...ticket,id:'g2-eeee',endedAt:200}]});
  await done(1);
  assert.deepEqual(read().runs[0].eventData.entries,['g2-eeee/200']);
  const cfg={url:'https://fixture.invalid',adapter:{kind:'custom',posts:'/p',identity:'/i',replies:'/r',health:'/h'}};
  const file='data/chbook-activity-'+createHash('sha256').update(cfg.url+'#{"kind":"custom","health":"/h","identity":"/i","posts":"/p","replies":"/r"}').digest('hex')+'.json';
  const config='data/chbook.json';
  save(config,cfg);
  const request={type:'request',id:'a'.repeat(32),body:'never-include'};
  save(file,{inbox:[request]});
  assert.equal((await post('',spec('chbook'))).status,201);
  save(config,{...cfg,url:'https://other.invalid'});
  await until(()=>read().schedules.some(s=>s.eventError));
  assert.equal(read().runs.length,1);
  save(file,{inbox:[request,{...request,id:'b'.repeat(32),resolved:true},{...request,id:'c'.repeat(32)}]});
  save(config,cfg);
  await done(2);
  assert.deepEqual(read().runs[0].eventData.entries,['c'.repeat(32)]);
  assert.equal(read().runs.length,2);
  assert.ok(!JSON.stringify(read()).includes('never-include'));
  console.log('PASS isolated GPU queue, CHBook scope, resolution and redaction');
}).catch(e=>{console.error(e);process.exitCode=1});
