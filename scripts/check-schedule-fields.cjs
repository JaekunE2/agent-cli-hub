'use strict';
const assert=require('node:assert/strict');
module.exports=function check({fields}){
  const original=require('../hub/schedule-fields').fields;
  const now=Date.UTC(2026,11,28);
  const target={cwd:process.cwd()};
  const base={target,name:'확인',prompt:'공유',trigger:{kind:'interval',everyMinutes:5}};
  const values=[
    {},{target:{appId:'demo',actionId:'start'}},{target:{termId:'1',cli:'cursor'}},
    {target:{sessionId:'x',cli:'gemini'}},{target:{projectId:'p',version:'v1',cli:'agy'}},
    {target:{...target,cli:'claude',fallbackAccountId:'other',referenceDirs:['dir']}},
    {target:{...target,model:'test',effort:'high'}},{target:{...target,accountId:'a',fallbackAccountId:'a'}},
    {target:{...target,taskId:'bad'}},{timeoutSec:29},{name:'😀'.repeat(61)},
    {trigger:{kind:'event',event:'gpu'}},{trigger:{kind:'cron',timeZone:'UTC',expression:'0 9 * * 1'}},
    {verification:{path:'../escape.test.js',behavior:'no'}},{verification:{path:'ok.test.mjs',behavior:'yes'}},
    {prompt:''},{misfire:'run_once',overlap:'queue'},{overlap:'replace'}
  ];
  function result(fn,value,previous){
    try{return JSON.parse(JSON.stringify(fn(value,previous,now)))}
    catch(e){if(!e.code)throw e;return e.code}
  }
  for(const patch of values){
    const value={...base,...patch};
    assert.deepEqual(result(fields,value),result(original,value));
    const prev=original(base,null,now);
    assert.deepEqual(result(fields,patch,prev),result(original,patch,prev));
  }
  console.log('Schedule field parity passed',values.length*2);
};
