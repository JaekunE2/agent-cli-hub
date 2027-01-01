'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const start=require('./native-server-fixture.cjs');
async function run(){
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'alerts-'));
  const key=require('node:crypto').randomUUID();
  fs.writeFileSync(path.join(dir,'.token'),key,{flag:'wx'});
  fs.mkdirSync(path.join(dir,'data'));
  const save=(name,v)=>fs.writeFileSync(path.join(dir,'data',name+'.json'),JSON.stringify(v));
  const project={id:'p',name:'P',tasks:[{id:'a',title:'A',version:2,stage:'review'}]};
  save('projects',{projects:[project],links:{p:{leaderTurns:[{id:'turn',blueprint:true}]}}});
  const schedule={schedules:[{id:'s',name:'schedule',state:'active'}],runs:[]};
  function add(id,status){
    schedule.runs.push({id,scheduleId:'s',createdAt:id,status,errorSummary:'private'});
    save('schedules',schedule);
  }
  add('1','failed');
  let server=await start(dir,key,null,null,true);
  const list=async()=>(await (await server.api('overview')).json()).attention;
  const mark=ids=>server.api('attention/seen',{method:'POST',headers:{'x-token':key,
    'content-type':'application/json'},body:JSON.stringify({ids})});
  try{
    const items=await list();
    assert.equal(items.length,3);
    assert(!JSON.stringify(items).includes('private'));
    for(const item of items){
      const fields=[item.kind,item.id,item.task,item.event,item.at,item.event?null:item.version];
      assert.equal(item.ackId,require('node:crypto').createHash('sha256').update(JSON.stringify(fields)).digest('hex'));
    }
    assert.equal((await mark(['bad'])).status,400);
    assert.equal((await mark(items.map(v=>v.ackId))).status,200);
    assert.deepEqual(await list(),[]);
    await server.stop(true);
    server=null;
    add('2','failed');
    server=await start(dir,key,null,null,true);
    assert.deepEqual(await list(),[]);
    add('3','succeeded');
    add('4','failed');
    assert.deepEqual((await list()).map(v=>v.event),['4']);
    console.log('Restart, legacy alert identities, retry deduplication, new failures passed');
  }finally{
    if(server)await server.stop(true);
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
