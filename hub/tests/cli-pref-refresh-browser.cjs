'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage();
  p.setDefaultTimeout(5000);
  let queries=0;
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.goto(app.url+'/#home');
  await p.waitForFunction(()=>booted);
  await p.route('**/api/projects/cli-options',async r=>{
   queries++;
   await new Promise(resolve=>setTimeout(resolve,60));
   await r.fulfill({json:{options:{codex:{defaultModel:'demo'}}}});
  });
  const reply=await p.evaluate(async()=>{
   state.cliOptions=null;
   const [a,b,c]=await Promise.all([loadCliOptions(),HUB_DIRECT_CLI.getCliOptions(true),api('/api/projects/cli-options')]);
   c.options.codex.defaultModel='edited';
   const pref={account:'demo',model:'alpha',effort:'high'};
   const sync=()=>syncServerAccountPrefs({byCli:{codex:{...pref}},byAccount:{demo:{...pref}}});
   sync();
   let n=0,fail=false;
   const save=Storage.prototype.setItem;
   Storage.prototype.setItem=function(key,v){
    if(/^ach\.(?:accountPrefs|cliDefaults)\./.test(key))n++;
    if(fail)throw new DOMException('full','QuotaExceededError');
    return save.call(this,key,v);
   };
   try{
    for(let i=0;i<10;i++)sync();
    const unchanged=n;
    pref.model='beta';
    sync();
    const changed=n-unchanged;
    saveCliDefaults('codex',{model:'local'});
    sync();
    fail=true;pref.model='gamma';sync();
    const rejected=readSavedAccountPref('demo','codex').model;
    fail=false;pref.model='beta';sync();
    return {rejected,models:[a.codex.defaultModel,b.codex.defaultModel],unchanged,changed,
      name:readSavedAccountPref('demo','codex').model,saved:readCliDefaultsMap().codex.model};
   }finally{Storage.prototype.setItem=save}
  });
  console.log(JSON.stringify({queries,...reply}));
  assert.equal(queries,1);
  assert.deepEqual(reply,{rejected:'gamma',models:['demo','demo'],unchanged:0,changed:2,name:'beta',saved:'beta'});
  assert.deepEqual(errors,[]);
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
