'use strict';
const a=require('node:assert/strict');
const {seed}=require('./wiki-components-fixture.cjs');
const title='배포 일정 · '+'ReleaseSchedule점검'.repeat(3);
const body=['## 확인 사항','본문 검색어','::토글 일정 | 다음 주','::탭 기획 | 초안 | 개발 | 구현',
 '::연결 projects | demo | '+title,'## '+title,'::목차',
 '| 배포 | 점검 | 요청 | 담당 | 준비 | 진행 |\n| --- | --- | --- | --- | --- | --- |\n| A | B | C | D | E | '+title+' |',
 '[[연결 문서]] [[검토 초안]]','마지막 문단\n'.repeat(32)].join('\n\n');
process.env.ACH_LANG='ko';
require('./phase-fixture.cjs')(seed,async({open,post,errors})=>{
 for(const project of [true,false]){
  const id=project?'demo':'team';
  const route=(project?'project-wiki':'session-groups/wiki')+'?id='+id;
  const create=async(title,body='',parent='home')=>{
   const r=await post(route+'&view=index',{action:'save',title,body,parent});
   a.equal(r.status,200);
   return (await r.json()).selected;
  };
  const doc=await create(title,body);
  await create('하위 기록','',doc);
  await create('연결 문서','[['+title+']]');
  for(const width of [1280,390]){
    const p=await open(width,page=>page.emulateMedia({reducedMotion:'reduce'}),width===390);
    const q=s=>p.locator(s),key=k=>p.keyboard.press(k);
    const hit=s=>width===1280?q(s).press('Enter'):q(s).tap();
    await p.evaluate(async({project,id})=>{
     (await import('/group-wiki.js')).showWiki({id,name:'문서 점검'},document.body,project);
    },{project,id});
    await q('[data-note-mode]').waitFor();
    await p.waitForFunction(()=>document.querySelector('link[data-wiki-style]')?.sheet);
    const fail=path=>p.evaluate(path=>{
     const original=window.api;
     window.api=(url,opts)=>{
      if(!url.includes(path))return original(url,opts);
      window.api=original;
      return Promise.reject(Error('테스트 요청 실패'));
     };
    },path);
    const ctx={p,q,hit,key,width,doc,title,fail,project};
    for(const part of project?['nav','edit','import']:['nav','edit']){
     await require('./astra-wiki-'+part+'.cjs')(ctx);
     console.log('PASS',part,project?'project':'group',width);
    }
    a.deepEqual(errors,[]);
    await p.close();
  }
 }
}).catch(e=>{console.error(e.message.split('Call log')[0].split('?')[0],e.stack?.match(/astra-wiki-[a-z]+\.cjs:\d+/)?.[0]);process.exitCode=1});
