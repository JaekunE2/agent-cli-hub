'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,key,h,work,wait,overview})=>{
  const id='mock-app';
  fs.mkdirSync(path.join(work,'out'));
  fs.writeFileSync(path.join(work,'out','report.html'),'<p>mock</p>');
  const app={id,name:'mock',cwd:work,outputs:{viewDir:'out'},session:{preferredAgent:'codex'}};
  fs.writeFileSync(path.join(dir,'data','apps.json'),JSON.stringify({apps:[app]}));
  const post=async(route,body={})=>{
    const r=await h.api('apps/'+id+'/'+route,{method:'POST',
      headers:{'x-token':key,'content-type':'application/json'},body:JSON.stringify(body)});
    const data=await r.json();a.equal(r.status,200,data.error);return data;
  };
  const {term,existing}=await post('session/open');
  a.equal(existing,false);
  const file=ext=>path.join(work,term.id+'.'+ext);
  await wait(()=>fs.existsSync(file('ready')));
  const sent=await post('send-to-chat',{termId:term.id,file:'report.html',prompt:'review the report'});
  a.equal(sent.delivered,true);
  await wait(()=>fs.existsSync(file('result')));
  const {sid}=JSON.parse(fs.readFileSync(file('result'),'utf8'));
  await wait(async()=>(await overview()).terms.find(t=>t.id===term.id)?.sessionId===sid);
  const reopened=await post('session/open');
  a.equal(reopened.existing,true);
  a.equal(reopened.term.id,term.id);
  a.equal(reopened.term.sessionId,sid);
  console.log('PASS app output first send and linked conversation reuse');
};
