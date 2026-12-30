'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
module.exports=async({work,h,key,pty,terms,wait,post})=>{
  const id='337';
  const nested="console.log('READY_NESTED');setTimeout(()=>{},2400)";
  const script="require('node:child_process').spawn(process.execPath,['-e',"+JSON.stringify(nested)+"],{stdio:'inherit',windowsHide:true})";
  fs.writeFileSync(work+'/nested.cjs',script);
  fs.writeFileSync(work+'/parent.cmd','@echo off\r\n"'+process.execPath+'" nested.cjs\r\n');
  const owner=await pty('spawn',{id,cmd:process.env.ComSpec,cwd:work,args:['/d','/c','parent.cmd'],
    env:{SystemRoot:process.env.SystemRoot},meta:{agent:'cmd',kind:'cmd',cwd:work}});
  const target={id,startedAt:owner.startedAt};
  try{
    await wait(async()=>(await pty('buf?id='+id)).buf.includes('READY_NESTED'));
    const route='term/children?id='+id+'&startedAt=';
    assert.equal((await h.api(route+'1')).status,409);
    const response=await h.api(route+target.startedAt);
    assert.equal(response.status,200);
    const data=await response.json();
    assert.equal(data.protected,true);
    const group=data.groups.find(g=>g.name==='node');
    assert(group&&group.count===2&&group.ramBytes>0);
    assert.equal(group.pids.length,2);
    const sample=await (await h.api('session-groups/metrics?force=1')).json();
    assert(sample.byGroup.__other__.topProcs.some(v=>v.name==='node'&&v.count===2&&v.ramBytes>0));
    assert.equal(sample.canRemoveDriver,true);
    assert(Array.isArray(sample.summary.orphanDrivers));
    assert.equal(typeof sample.summary.orphanPlaywrightProcs,'number');
    assert.equal(typeof sample.summary.orphanPlaywrightRamBytes,'number');
    const orphan=(body,extra={})=>h.api('session-groups/orphan-driver',{method:'POST',
      headers:{'x-token':key,'content-type':'application/json',...extra},body:JSON.stringify(body)});
    assert.equal((await orphan({pid:1,born:1},{'x-forwarded-for':'10.0.0.2'})).status,403);
    assert.equal((await orphan({pid:0,born:1})).status,409);
    assert.equal((await orphan({pid:1,born:1})).status,409);
    assert(!JSON.stringify(data).includes('nested.cjs'));
    await post('close',{...target,killPids:group.pids},409);
    console.log('PASS live nested test processes, memory groups, stale identity and protected close');
  }finally{
    await wait(async()=>(await terms()).some(t=>t.id===id&&t.exited!==null));
  }
};
