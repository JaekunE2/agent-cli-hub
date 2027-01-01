'use strict';
const a=require('node:assert/strict');
require('./review-fallback-fixture.cjs')(async({create,models,cli,local,state})=>{
  async function run(model,fallbacks,attempts,reason,approved){
    const before=models().length,start=state.calls.length;
    const {complete,board}=await create(model,fallbacks);
    const result=await complete();
    const project=await board(),card=project.tasks[0];
    a.deepEqual(models().slice(before),attempts,model);
    const calls=state.calls.slice(start);
    a.deepEqual(calls.map(v=>[v.model,v.reasoning_effort]),approved?[['demo','high']]:[],model);
    a.equal(result.approved,approved,model);
    a.equal(card.stage,approved?'done':'review');
    a.equal(card.reviewStatus,approved?'approved':'error');
    a.equal(card.reviewPaused,!approved);
    const {agent,model:last,effort}=approved?local:cli(attempts.at(-1));
    a.deepEqual(card.reviewExecution,{agent,model:last,effort,selectionReason:reason,
      fallbackCount:attempts.length+calls.length-1});
    a.equal(project.reviewSettings.target.account,'');
    a.doesNotMatch(JSON.stringify([result,card]),/private-fixture-text/);
    if(!approved){
      a.equal((await complete({force:false})).skipped,true);
      a.equal(models().length,before+attempts.length);
      a.equal(state.calls.length,start);
    }
    console.log('PASS',attempts.join(' → '),approved?'→ demo':'paused',reason);
  }
  for(const [model,reason] of [['quota','quota'],['rate','rate-limit'],['missing','unavailable']]){
    await run(model,[cli('skip','different-profile'),local],[model],reason,true);
  }
  // CLI auth excludes the rest of that CLI, even after a different eligible failure.
  await run('quota',[cli('quota'),cli('auth','default'),cli('skip'),local],['quota','auth'],'auth',true);
  await run('auth',[cli('skip')],['auth'],'configured',false);
  await run('rate',[cli('missing','__cli__:codex')],['rate','missing'],'rate-limit',false);
  await run('quota',[],['quota'],'configured',false);
  for(const model of ['configuration','version','connection']){
    await run(model,[local],[model],'configured',false);
  }
}).catch(e=>{console.error(e);process.exitCode=1});
