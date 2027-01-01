'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({dir,h})=>{
  const root=dir+'/data/codex-cli-tokens',owner='sample@example.invalid';
  const now=Date.now()-10000,reset=Math.floor(now/1000)+12000,month=new Date(now).toISOString().slice(0,7);
  const entry={model:'gpt-6.2-sol',effort:'high',reset,plan:'plus',ts:now,weeklyUsed:45,tokens:[1000,200,0,50,5]};
  const events={first:entry,second:{...entry,ts:now+1000,weeklyUsed:49},unknown:{...entry,reset:reset-3}};
  const windows={[reset]:[{account:owner,plan:'plus'}],[reset-3]:[{account:owner},{account:'second'}]};
  fs.mkdirSync(root+'-shards');
  fs.writeFileSync(root+'-shards/'+month+'.json',JSON.stringify({first:entry,second:{...entry,tokens:[3,0,0,0,0]}}));
  const current={sharded:true,shards:[month,'../skip'],windows,events:{second:events.second,unknown:events.unknown}};
  fs.writeFileSync(root+'.json',JSON.stringify(current));
  const read=async q=>{
    const r=await h.api('codex/tokens?'+q);
    a.equal(r.status,200);return r.json();
  };
  const week=await read('week&account=sample');
  a.deepEqual(week.groups,[{account:owner,model:entry.model,effort:'high',events:2,input_tokens:2000,
    cached_input_tokens:400,cache_write_input_tokens:0,output_tokens:100,reasoning_output_tokens:10,
    uncached_input_tokens:1600,total_tokens:2100}]);
  a.deepEqual(week.periods,[{account:owner,startAt:(reset-604800)*1000,resetAt:reset*1000}]);
  a.deepEqual(week.observations,[{account:owner,reset,from:45,to:49,fromAt:now,toAt:now+1000,changePoints:4}]);
  a.equal(week.estimates.length,1);
  const estimate=week.estimates[0],costUsd=(1600*2+400*0.1+100*10)/1e6,percent=100*costUsd/50;
  for(const [field,value] of Object.entries({costUsd,accountUsed:49,percent,basisUsd:50,anchorAt:now+1000,observedLocalPercent:percent})){
    a.ok(Math.abs(estimate[field]-value)<1e-10,field);
  }
  a.equal(estimate.costSource,'model-rate');
  a.equal(estimate.tokenSource,'cli-log');
  a.equal((await read('week')).groups.find(r=>!r.account).events,1);
  a.equal((await read('account=unknown')).groups.length,0);
  a.deepEqual(JSON.parse(fs.readFileSync(root+'.json')),current);
  console.log('PASS Codex token shards, merged overrides, account ambiguity, quota and weekly groups');
};
