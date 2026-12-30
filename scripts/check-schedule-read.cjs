'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async function check(cwd,server,key){
  const dir=path.join(cwd,'data'),file=path.join(dir,'schedules.json');
  fs.mkdirSync(dir);
  const read=(suffix='',headers={})=>server.api('schedules'+suffix,{headers:{'x-token':key,...headers}});
  const at='2026-12-29T00:00:00.000Z';
  const s={id:'job',revision:1,name:'예약',state:'paused',trigger:{kind:'event',event:'file',target:'private'},
    target:{cwd:'private',accountId:'private',referenceDirs:['private']},prompt:'private'};
  const runs=Array.from({length:101},(_,i)=>({id:'00000000-0000-4000-9000-'+String(i).padStart(12,'0'),
    scheduleId:s.id,status:'succeeded',trigger:'manual',createdAt:at,slotAt:at,finishedAt:at,
    targetSnapshot:{primaryCwd:'private'},outputSummary:'private',errorSummary:''}));
  try{
    assert.equal((await read('',{'x-token':'wrong'})).status,401);
    assert.deepEqual((await (await read()).json()).items,[]);
    fs.writeFileSync(file,JSON.stringify({schemaVersion:1,seq:9,schedules:[s,{...s,id:'old',state:'archived'}],runs,manualRequests:{}}));
    const list=await (await read()).json();
    assert.equal(list.seq,9);
    assert.equal(list.items.length,1);
    assert.equal(list.items[0].lastRun.id,runs.at(-1).id);
    assert.equal((await (await read('/job')).json()).item.prompt,'private');
    for(const suffix of ['','/job','/job/runs']){
      const response=await read(suffix,{'x-hub-relay-internal':'1'});
      assert.equal(response.status,200);
      assert(!(await response.text()).includes('private'));
    }
    const query=new URLSearchParams('limit=100');
    for(let i=0;i<2;i++){
      const page=await (await read('/job/runs?'+query)).json();
      const items=runs.slice().reverse().slice(i*100,(i+1)*100)
        .map(row=>({...row,targetSnapshot:{canVerify:true,primaryCwd:'private'}}));
      const nextCursor=i?null:Buffer.from(JSON.stringify([at,items.at(-1).id])).toString('base64url');
      assert.deepEqual(page,{items,nextCursor,seq:9});
      query.set('before',page.nextCursor);
    }
    assert.equal((await read('/other')).status,404);
    for(const q of ['limit=0','limit=101','limit=02','before=bad','before=']){
      assert.equal((await read('/job/runs?'+q)).status,400);
    }
    fs.writeFileSync(file,'{');
    assert.equal((await read()).status,503);
    assert.equal(fs.readFileSync(file,'utf8'),'{');
  }finally{fs.rmSync(file,{force:true});fs.rmdirSync(dir)}
};
