'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const terminal=require('../../scripts/native-schedule-terminal.cjs');

module.exports=width=>terminal(async f=>{
  const {cwd,post,pty,buf,until,get}=f;
  const ref=path.join(cwd,'reference');
  fs.mkdirSync(ref);
  const runs=()=>JSON.parse(fs.readFileSync(cwd+'/data/schedules.json','utf8')).runs.reverse();
  async function add(name,parent){
    const trigger=parent?{kind:'event',event:'succeeded',target:parent.id}:{kind:'interval',everyMinutes:10};
    const target={sessionId:'sample',referenceDirs:name==='summary'?[ref]:[]};
    const r=await post('',{name,prompt:name,target,trigger,activate:!!parent});
    a.equal(r.status,201);
    return (await r.json()).item;
  }
  const source=await add('collect'),step=await add('summary',source),end=await add('verify',step);
  const start=async()=>{
    const r=await post('/'+source.id+'/run',{revision:source.revision,requestId:randomUUID()});
    a.equal(r.status,201);
  };
  async function finish(n){
    await until(async()=>(await buf()).match(/received/g)?.length===n);
    await pty('/meta',{meta:{turnEndedAt:Date.now()}});
    await until(()=>runs().filter(r=>r.status==='succeeded').length===n);
  }
  // Missing input fails before delivery. An app that already ran must not be replayed.
  fs.rmdirSync(ref);
  await start();
  await finish(1);
  await until(()=>runs()[1]?.status==='failed');
  const [parent,failed]=runs();
  a.equal(failed.reason,'TARGET_MISSING');
  a.equal(failed.parentRunId,parent.id);
  a.equal((await get('/'+step.id+'/runs')).items[0].retryable,true);
  fs.mkdirSync(ref);
  const initial=[source.id,step.id],ids=()=>runs().map(r=>r.scheduleId);
  await require('./schedule-chain-dialog.cjs')(f,width,failed,()=>a.deepEqual(ids(),initial));
  await finish(2);
  const expected=[...initial,step.id];
  a.deepEqual(ids(),expected);
  a.equal(runs()[2].retryOf,failed.id);
  a.equal(runs()[2].parentRunId,parent.id);
  // A new parent advances all three steps, proving the last step was active.
  await start();
  for(const n of [3,4,5])await finish(n);
  a.deepEqual(ids(),[...expected,...initial,end.id]);
  a.equal(runs()[5].parentRunId,runs()[4].id);
  a.equal(fs.readFileSync(cwd+'/input-count','utf8'),'11111');
  console.log('PASS',width,'retry cancel, approval, selected step only and fresh 3-step chain');
},{seed:cwd=>require('../../scripts/native-check-assets.cjs')().ui(cwd,false)});
