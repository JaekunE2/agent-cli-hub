'use strict';
const a=require('node:assert/strict');
const fixture=require('./update-phase-fixture.cjs');

async function run(mode){
  await fixture(async({data,post})=>{
    const {cmd,head,old,next,read,save,check}=data;
    const branch=()=>cmd('rev-parse','refs/heads/main');
    const rollback=async status=>a.equal((await post('system/update/rollback',{})).status,status,mode);
    if(mode==='diverged')cmd('commit','--allow-empty','-m','local branch');
    const original=head();
    a.equal((await post('system/update/apply',{tag:'v2.0.0'})).status,200);
    a.equal(head(),next);
    const state=read();
    if(mode==='diverged'){
      a.equal(state.rollback.fastForward,false);
      a.equal(branch(),original);
    }else{
      a.equal(branch(),next);
      // Interrupted after detaching the old version, before or after the reference update.
      cmd('checkout','--detach',old);
      state.rollback.restoring=true;
      save(state);
      if(mode==='concurrent'){
        const newer=cmd('commit-tree',cmd('rev-parse',next+'^{tree}'),'-p',next,'-m','parallel work');
        cmd('update-ref','refs/heads/main',newer,next);
        await rollback(409);
        a.equal(branch(),newer);
        a.equal(read().rollback.applied,next);
        check();
        console.log('PASS concurrent commit retained across interrupted rollback');
        return;
      }
      if(mode==='after')cmd('update-ref','refs/heads/main',old,next);
    }
    await rollback(200);
    a.equal(head(),original);
    a.equal(branch(),original);
    a.equal(cmd('symbolic-ref','--short','HEAD'),'main');
    a.equal(read().rollback,null);
    check();
    console.log('PASS update branch recovery',mode);
  });
}
(async()=>{
  for(const mode of ['before','after','concurrent','diverged'])await run(mode);
})().catch(e=>{console.error(e);process.exitCode=1});
