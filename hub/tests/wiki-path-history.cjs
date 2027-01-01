'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const id='concepts/공유 문서 1280.md';
const old='# 저장 확인\n\n- [ ] 확인',updated=old.replace('[ ]','[x]');
require('./phase-fixture.cjs')(dir=>dir,async({dir,post})=>{
  const call=async b=>{
    const response=await post('shared-library',b);
    const r=await response.json();
    a.equal(response.status,200,b.action+' '+(r.error||'request failed'));
    return r;
  };
  for(const length of [70,108,148,228]){
    const parent=path.join(dir,'위'.repeat(Math.max(12,length-dir.length)));
    const root=path.join(parent,'Hub Wiki');
    fs.mkdirSync(root,{recursive:true});
    fs.writeFileSync(path.join(dir,'data/shared-library.json'),JSON.stringify({parent}));
    const {binding}=await call({action:'list'});
    a.ok(binding);
    const action='save';
    await call({binding,action,category:'concepts',title:'공유 문서 1280',text:old});
    const read=async()=>(await call({action:'list'})).pages.find(p=>p.id===id);
    const {revision}=await read();
    console.log('Created at length',root.length);
    await call({action,binding,id,revision,text:updated});
    a.equal((await read()).text,updated);
    const history={action:'history',binding,id};
    const {versions}=await call(history);
    a.equal(versions.length,1);
    a.equal((await call({...history,version:versions[0]})).text,old);
    const stale=await post('shared-library',{action,binding,id,revision,text:'stale'});
    a.equal(stale.status,400);
    a.equal((await read()).text,updated);
    console.log('PASS wiki update, history and stale revision',root.length);
  }
}).catch(e=>{console.error(e.message.split('?')[0].slice(0,160),
 e.stack?.match(/wiki-path-history\.cjs:\d+/g));process.exitCode=1});
