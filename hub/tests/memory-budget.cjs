'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
require('./phase-fixture.cjs')(require('./memory-fixture.cjs'),async({dir,data,post})=>{
  const run=async(route,body)=>{
    const r=await post(route,body);
    a.equal(r.status,200,route+' '+(body.action||''));
    return r.json();
  };
  const call=(action,body)=>run('project-memory',{action,cwd:data.cwd,...body});
  for(let i=0;i<12;i++){
    await call('save',{text:'회상 예산 '+i+'번 확인 필요. '+'자료 검토 '.repeat(80)});
  }
  const summary=await call('search',{query:'회상 예산'});
  a.equal(summary.items.length,12);
  a.ok(summary.items.every(i=>i.confidence==='추정'));
  a.ok(summary.shouldFlush&&summary.tokens<=summary.budget&&summary.trimmed>0);
  a.ok(summary.tiers.closetChars<=500&&summary.tiers.drawerChars<=8000);
  a.ok(summary.tiers.drawerChars>summary.tiers.closetChars);
  const root=path.join(dir,'demo-vault'),slots=path.join(dir,'.codex','skills');
  fs.mkdirSync(root);
  fs.mkdirSync(slots,{recursive:true});
  await run('vault/dir',{vaultDir:root});
  for(const name of ['review-tool','review-old','other-tool']){
    await run('vault/skill',{name,action:'save',enabled:name!=='review-old',targets:['codex'],sync:false,
      content:'---\nname: '+name+'\ndescription: local reference\n---\nlocal test\n'});
    fs.symlinkSync(path.join(root,'skills',name),path.join(slots,name),'junction');
  }
  const lookup=agent=>call('search',{agent,query:'review'});
  a.deepEqual((await lookup('codex')).skills,['review-tool']);
  a.deepEqual((await lookup('claude')).skills,[]);
  console.log('PASS budgets, 80% threshold, inferred status, active skills',summary.tokens+'/'+summary.budget);
}).catch(e=>{console.error(e);process.exitCode=1});
