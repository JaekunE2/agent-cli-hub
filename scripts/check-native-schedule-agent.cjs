'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const wait=require('node:timers/promises').setTimeout;
require('./native-schedule-terminal.cjs')(async({post,pty,buf,restart,until,cwd})=>{
  const source='test-source',id='source';
  const code="process.stdin.setRawMode(true);process.stdin.on('data',b=>{if(b.toString().includes('END-TEST'))process.exit(0)});console.log('source-ready');setTimeout(()=>process.exit(4),45000)";
  const spec=(from,to)=>({name:'follow',prompt:'inspect',target:{sessionId:to},activate:true,
    trigger:{kind:'event',event:'agent',target:from}});
  const read=()=>JSON.parse(fs.readFileSync(path.join(cwd,'data/schedules.json'),'utf8'));
  const update=meta=>pty('/meta',{id,meta});
  const info=async()=> (await pty('/info')).terms.find(t=>t.id===id);
  await pty('/spawn',{id,cmd:process.execPath,args:['-e',code],cwd,
    env:{Path:process.env.Path,SystemRoot:process.env.SystemRoot},
    meta:{agent:'codex',sessionId:source,status:'idle',cwd,turnEndedAt:100,title:'not-for-scheduler',queuedChat:['not-for-scheduler']}});
  const original=await info();
  try{
    await until(async()=> (await pty('/buf?id=source')).buf.includes('source-ready'));
    const selection=await pty('/schedule-sources',{sessions:[source]});
    assert.deepEqual(selection.terms.map(t=>t.id),[id]);
    assert.equal(selection.terms[0].meta.turnEndedAt,100);
    assert.ok(!JSON.stringify(selection).includes('not-for-scheduler'));
    assert.deepEqual((await pty('/schedule-sources',{sessions:['absent']})).terms,[]);
    assert.equal((await post('',spec('sample','sample'))).status,400);
    assert.equal((await post('',spec('absent','sample'))).status,400);
    const saved=await post('',spec(source,'sample'));
    assert.equal(saved.status,201);
    assert.equal((await post('',spec('sample',source))).status,400);
    await update({turnEndedAt:200,turnAborted:true});
    await wait(4500);
    assert.equal(read().runs.length,0);
    await update({turnEndedAt:300,turnAborted:false,accountId:'other'});
    await until(()=>read().schedules[0].eventError);
    assert.equal(read().runs.length,0);
    await update({turnEndedAt:400,accountId:'default'});
    await until(async()=> (await buf()).includes('received'));
    assert.deepEqual(read().runs[0].eventData.entries,['400']);
    await pty('/meta',{meta:{turnEndedAt:Date.now()}});
    await until(()=>read().runs[0].status==='succeeded');
    await restart();
    await wait(4500);
    assert.equal(read().runs.length,1);
    assert.equal((await buf()).match(/received/g).length,1);
    console.log('PASS agent trigger, aborted turn, account guard, cycle and restart');
  }finally{
    const t=await info();
    if(t?.pid===original.pid&&t.startedAt===original.startedAt&&t.exited===null){
      await pty('/write',{id,data:'END-TEST'});
      await until(async()=> (await info()).exited!==null);
    }
  }
}).catch(e=>{console.error(e);process.exitCode=1});
