'use strict';
const a=require('node:assert/strict');

async function check({local,remote,alias,privateId,key,secret}){
  const quota=await local('agy/quota?force=1');
  a.equal(quota.swapAccounts.length,2);
  a.equal(quota.swapAccounts.filter(r=>r.active).length,1);
  const routes=['switch/candidates','projects/accounts?agent=agy','projects/accounts?agent=codex'];
  for(const get of [local,remote]){
    const full=get===remote;
    const results=[];
    for(const route of routes){
      await get(route,true); // forwarded local request or readonly relay
      const result=await get(route);
      const text=JSON.stringify(result,(k,v)=>!full&&route===routes[1]&&k==='id'&&v==='agyswap:sample@example.test'?'':v);
      a(!/@|%40|example\.test|auth\.json|native-account-display-|authPath|apiKey/i.test(text)
        &&!text.includes(key)&&!text.includes(secret),'private account data in '+route);
      results.push(result);
    }
    const [{candidates,accountPrefs},{accounts:agy},{accounts:codex}]=results;
    if(full)a(accountPrefs===undefined,'relay omits account preferences');
    for(const list of [candidates.filter(r=>r.agent==='codex'),codex]){
      a(list.some(r=>r.id===alias&&r.label==='ms'),'preserve alias');
      const masked=list.find(r=>r.id===privateId);
      a(masked?.label?.trim()&&![alias,privateId].some(id=>masked.label.includes(id)),'safe fallback label');
    }
    const rows=candidates.filter(r=>r.agent==='agy');
    a.equal(rows.length,3,'one API key and two logins');
    for(const list of [rows,agy])a(list.some(r=>r.id==='gm'&&r.label==='Gemini API'));
    const active=rows.find(r=>r.active===true),standby=rows.find(r=>r.standby===true);
    a(active?.googleLogin===true&&active.default&&active.selectable===true&&!active.standby,'active AGY default');
    a(active.name==='Fixture'&&active.plan==='Pro'&&active.label.includes(active.name));
    a(standby?.googleLogin===true&&standby.active===false&&standby.selectable===false&&!standby.best,'standby disabled');
    a(standby.name==='Inactive'&&standby.label.includes(standby.name));
    a(active.id&&standby.id&&active.id!==standby.id,'distinct login ids');
    a.equal(agy.length,2,'project accounts exclude standby');
    a(agy.some(r=>r.id!=='gm'&&r.label.includes('Fixture')));
  }
}
require('./native-account-display-fixture.cjs')(check).then(()=>{
  console.log('PASS local and full relay account names, active/standby, privacy and readonly denial');
}).catch(e=>{console.error(e.message);process.exitCode=1});
