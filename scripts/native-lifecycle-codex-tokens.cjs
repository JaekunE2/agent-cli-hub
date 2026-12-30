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
  const ref=require('../hub/codex-token-report').reportTokens({events,windows},{account:'sample',week:true});
  a.equal(week.estimates.length,1);
  a.deepEqual(week.groups,ref.groups);a.deepEqual(week.periods,ref.periods);a.deepEqual(week.observations,ref.observations);
  for(const field of ['costUsd','accountUsed','percent','basisUsd','anchorAt','observedLocalPercent']){
    a.ok(Math.abs(week.estimates[0][field]-ref.estimates[0][field])<1e-10,field);
  }
  a.equal((await read('week')).groups.find(r=>!r.account).events,1);
  a.equal((await read('account=unknown')).groups.length,0);
  a.deepEqual(JSON.parse(fs.readFileSync(root+'.json')),current);
  console.log('PASS Codex token shards, merged overrides, account ambiguity, quota and weekly groups');
};
