'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),crypto=require('node:crypto');
module.exports=async({cwd,host,key,get,query,done,head,load})=>{
  const url='projects/version-release'+query;
  const id=done.id;
  const runs=[{project:id,task:'task',kind:'behavior',group:'build',status:'pass',createdAt:20,commit:head},
    {project:id,task:'task',kind:'behavior',group:'build',status:'fail',createdAt:10,commit:head}];
  fs.writeFileSync(cwd+'/data/verification-runs.json',JSON.stringify(runs));
  const status=async()=>load('version-release'+query);
  const state=await status();
  a.equal(state.local,true);
  a.equal(state.confirmedAt,0);
  a.deepEqual(state.checks,[{id:'task',status:'pass'}]);
  const post=async(extra,code=200)=>{
    const r=await host.api(url,{method:'POST',headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({revision:done.revision,expectedAt:0,commit:head,confirmed:true,...extra})});
    const b=await r.json();a.equal(r.status,code,b.error);return b;
  };
  await post({revision:done.revision-1},409);
  await post({commit:'f'.repeat(40)},409);
  const {confirmedAt}=await post({});
  a.ok(confirmedAt>0);
  await post({},409);
  const file=cwd+'/data/project-releases/'+crypto.createHash('sha256').update(id).digest('hex')+'.json';
  a.deepEqual(JSON.parse(fs.readFileSync(file)),{'1.0.0':{commit:head,at:confirmedAt}});
  const full=await get('/api/'+url,{},'GET','full');
  a.equal(JSON.parse(full.body).local,false);
  a.equal(JSON.parse(full.body).confirmedAt,confirmedAt);
  a.equal((await get('/api/'+url,{},'POST','full','e30=')).status,403);
  const summary=await load('version-release'+query+'&summary=1');
  a.equal(summary.versions[0].pass,1);
  a.equal(summary.versions[0].confirmedAt,confirmedAt);
  a.equal((await post({confirmed:false,expectedAt:confirmedAt})).confirmedAt,0);
  runs[0].commit='9'.repeat(40);
  fs.writeFileSync(cwd+'/data/verification-runs.json',JSON.stringify(runs));
  a.equal((await status()).checks[0].status,'unknown');
  console.log('PASS release records, stale verification, CAS and remote read-only');
};
