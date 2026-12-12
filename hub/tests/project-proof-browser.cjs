'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
 const card={id:'a',stage:'review',title:'Phone',after:[],detail:'Goal',termId:'',
   checks:['A','B','C','D'],behavior:'unknown',lastRun:{startedAt:5000},
   checkResults:[{verdict:'APPROVE'},{verdict:'REJECT',reason:'Long label'},{verdict:'UNVERIFIED'},{verdict:'APPROVE'}]};
 const project={id:'p',revision:1,name:'Proof',agent:'codex',sessionIds:[],tasks:[card,{...card,id:'b',title:'Other'}]};
 const fixture=await require('./browser-fixture')({hidden:()=>new Set(),listSubChats:()=>[],vaultRuns:()=>[]},(u,q,r)=>{
   const response={'/api/projects':{projects:[project]},'/api/projects/behavior-verification':{
     behavior:'unknown',runs:[{id:'r',group:'g',kind:'behavior',status:'pass',createdAt:100,
     criteria:{behavior:'Press Save'},older:true,path:'test.cjs',version:'original'}]}}[u.pathname];
   if(!response)return false;r.end(JSON.stringify(response));return true;
 });
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
   for(const width of [320,1024]){
    const p=await b.newPage({viewport:{width,height:690}});
    p.on('pageerror',e=>{throw e;});p.setDefaultTimeout(6000);
    await p.goto(fixture.url+'/#projects:p:board');
    const d=p.locator('[data-task=a] .pj-checks');
    await d.locator('summary').press('Enter');
    assert.match(await d.textContent(),/반려 1 · 미확인 1 · 통과 2/);
    assert.deepEqual(await d.locator('li').evaluateAll(rows=>rows.map(row=>row.value)),[2,3,1,4]);
    await p.locator('[data-task=b] .pj-checks summary').click();
    assert.equal(await p.locator('.pj-task .pj-checks[open]').count(),2);
    await p.click('[data-task=a] [data-task-proof]');
    await p.locator('[data-older] details[open] summary:focus').waitFor();
    assert.equal(await p.locator('[data-older] .badge.ok').count(),0);
    assert.match(await p.locator('[data-behavior-scope]').textContent(),/Phone/);
    assert.equal(await p.locator('[data-task-checks] li').count(),4);
    console.log('PASS card checks, evidence and prior run isolation',width);
   }
 }finally{await b.close();await fixture.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
