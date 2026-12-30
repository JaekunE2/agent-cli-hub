'use strict';
const a=require('node:assert/strict');
module.exports=async({h,rows,read,store,base,call})=>{
  const first={source:base+'hub',adapter:'hub'};
  await call(undefined,403,'GET',true);
  await call(first,403,'POST',true);
  await call({...first,adapter:'unknown'},400);
  await call({...first,source:first.source+'?a=1'},400);
  await call({...first,adapter:'items'},400);
  a.deepEqual(read(),store);
  for(const adapter of Object.keys(rows)){
    const body={adapter,source:base+adapter};
    const before=read();
    const preview=await call({...body,preview:true});
    a.equal(preview.count,1,adapter);
    a.equal(preview.names.length,1);
    a.deepEqual(read(),before);
    a.equal((await call(body)).count,1,adapter);
  }
  const list=await (await h.api('apps-store/adapters')).json();
  for(const adapter of Object.keys(rows)){
    a.ok(list.sources.some(s=>s.url===base+adapter&&s.adapter===adapter));
  }
  const catalog=await call();
  const byKey=Object.fromEntries(catalog.entries.map(e=>[e.key,e]));
  for(const kind of ['kept',...Object.keys(rows)])a.ok(byKey['team/'+kind],kind);
  a.deepEqual(byKey['team/github'].tags,['local']);
  const one=byKey['team/hub'];
  a.deepEqual([one.installedId,one.installed,one.installedDigest],['saved','1','d']);
  a.ok(!byKey['team/draft']);
  const before=read();
  await call({source:first.source},403,'DELETE',true);
  await call({...first,adapter:'array'},400);
  a.deepEqual(read(),before);
  await call(first,200,'DELETE');
  a.ok(!read().sources.some(s=>s.url===first.source));
  a.ok(read().sources.some(s=>s.url===base+'items'));
};
