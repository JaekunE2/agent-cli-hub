'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({dir,h,post,spec,work})=>{
  const registry=dir+'/ai-usage';
  fs.mkdirSync(registry,{recursive:true});
  const file=registry+'/accounts.json';
  const original=fs.existsSync(file)?fs.readFileSync(file):null;
  const choices=async()=>(await (await h.api('schedules')).json()).capabilities.cli;
  const exe=dir+'/agy.cmd',backup=exe+'.hold';
  fs.renameSync(exe,backup);
  try{
    const account={type:'codex',id:'selected',label:'예약 계정',authPath:'unused.json'};
    fs.writeFileSync(file,JSON.stringify({accounts:[account]}));
    const cli=await choices();
    const agy=cli.find(v=>v.id==='agy');
    a.equal(agy.available,false);a.equal(agy.reason,'RUNNER_UNAVAILABLE');
    const codex=cli.find(v=>v.id==='codex');
    a.deepEqual(codex.accounts,[{id:'selected',label:'예약 계정'}]);
    for(const v of cli)a.equal(new Set(v.accountIds).size,v.accountIds.length);
    a.ok(codex.accountIds.includes('default')&&codex.accountIds.includes('selected'));
    a.ok(agy.accountIds.includes('default')&&!agy.accountIds.includes('selected'));
    a.ok(!JSON.stringify(cli).includes('unused.json'));
    const unavailable=await post('',{...spec,target:{cwd:work,cli:'agy'}});
    a.equal(unavailable.status,503);
    const draft=await post('',{...spec,activate:false,target:{cwd:work,cli:'agy'}});
    a.equal(draft.status,201);
    const {item}=await draft.json();
    a.equal((await post('/'+item.id+'/resume',{revision:item.revision})).status,503);
    a.equal((await post('/'+item.id+'/run',{revision:item.revision,requestId:require('node:crypto').randomUUID()})).status,503);
    a.deepEqual((await (await h.api('schedules/'+item.id+'/runs')).json()).items,[]);
    const missing=await post('',{...spec,target:{cwd:work,cli:'codex',accountId:'missing'}});
    a.equal(missing.status,400);
  }finally{
    fs.renameSync(backup,exe);
    if(original)fs.writeFileSync(file,original);else fs.unlinkSync(file);
  }
  a.equal((await choices()).find(v=>v.id==='agy').available,true);
  console.log('PASS scheduler CLI discovery, account metadata, missing runner refusal and restoration');
};
