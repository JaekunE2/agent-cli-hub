'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
require('./review-fallback-fixture.cjs')(async({dir,create,models,cli,local,state})=>{
  // A CLI plan is not a verdict. A verdict must account for every requested check.
  for(const [model,expected,stage] of [
    ['wrong','error','review'],['empty','error','review'],
    ['pass','approved','done'],['reject','rejected','doing'],['quota','approved','done'],
  ]){
    const start=models().length, fallback=model==='quota';
    const {complete,board}=await create(model,fallback?[cli('pass','__cli__:codex'),local]:[local]);
    const result=await complete();
    const card=(await board()).tasks[0];
    a.deepEqual(models().slice(start),fallback?['quota','pass']:[model]);
    a.equal(state.calls.length,0,'Unexpected HTTP retry');
    const schema=JSON.parse(fs.readFileSync(dir+'/seen-schema.json','utf8'));
    a.deepEqual([...schema.required].sort(),['checks','reason','verdict']);
    a.equal(schema.additionalProperties,false);
    a.equal(result.reviewStatus,expected,model+' '+card.reviewNote);
    a.equal(result.approved,expected==='approved');
    a.equal(card.reviewStatus,expected);
    a.equal(card.stage,stage);
    a.equal(card.reviewPaused,!result.approved);
    a.deepEqual(card.reviewExecution,{agent:'codex',model:fallback?'pass':model,effort:'low',
      selectionReason:fallback?'quota':'configured',fallbackCount:fallback?1:0});
    if(expected==='error')a.equal(card.checkResults,undefined);
    else {
      const check=card.checkResults[0];
      a.equal(check.id,1);
      a.equal(check.verdict,result.approved?'APPROVE':'REJECT');
      a.equal(check.reason,result.approved?'verified':'incorrect value');
    }
    console.log('PASS CLI',model,expected,stage);
  }
  for(const [model,checks] of [['empty',[]],['omitted',undefined],['null-checks',null]]){
    state.checks=checks;
    for(const [target,other] of [[cli(model),local],[local,cli('pass')]]){
      const from=models().length,http=state.calls.length;
      const reviewSettings={source:'custom',target,autoFallback:false,fallbacks:[other]};
      const {complete,board}=await create(model,[],'no checks',{checks:[],reviewSettings});
      const result=await complete(),ok=model==='empty';
      const card=(await board()).tasks[0];
      a.deepEqual(models().slice(from),target===local?[]:[model]);
      a.deepEqual(state.calls.slice(http),target===local?['demo']:[]);
      a.equal(result.approved,ok);
      a.equal(card.stage,ok?'done':'review');
      a.equal(card.reviewPaused,!ok);
      a.equal(card.reviewExecution.fallbackCount,0);
      console.log('PASS no checks',target.agent,model,card.stage);
    }
  }
},require('./review-fallback-mock.cjs').empty).catch(e=>{console.error(e);process.exitCode=1});
