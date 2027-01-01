'use strict';
const assert = require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
 const tasks=Array.from({length:10},(_,i)=>({id:'t'+i,title:'작업 '+i,after:i?['t'+(i-1)]:[],
   detail:'긴 검증 조건입니다. '.repeat(9),stage:['planned','doing','review','merge','done'][i%5]}));
 const project={id:'a',tasks,name:'사용자 관리 서비스 개선 및 운영',goal:'메뉴 정리',cwd:'D:/sample',agent:'codex',termIds:[]};
 const app=await require('./browser-fixture')({list:()=>[project],tokenSummary:()=>({}),allSubChats:()=>({}),listSubChats:()=>[],vaultRuns:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const width of [320,390,768,1280,1440]){
   const p=await b.newPage({viewport:{width,height:844}}),errors=[];
   p.on('pageerror',e=>errors.push(e.stack));p.setDefaultTimeout(4800);
   await p.goto(app.url+'/#projects');
   const board=p.locator('.pj-board');
   await board.waitFor();
   if(width<=390){
    const initial=await p.getAttribute('html','data-theme')||'system';
    for(const theme of ['light','dark','black','neural','matrix']){
     await p.evaluate(t=>applyTheme(t,{remote:true}),theme);
     await p.evaluate(()=>document.fonts.ready.then(()=>true));
     assert.equal(await p.getAttribute('html','data-theme'),theme);
     const y=(await board.boundingBox()).y;
     assert.ok(y<400,theme+' '+width+' board top '+y);
     assert.ok(await p.locator('#view').evaluate(el=>el.scrollWidth<=el.clientWidth));
    }
    await p.evaluate(t=>applyTheme(t,{remote:true}),initial);
   }
   if(width>=1280) assert.equal(await board.evaluate(e=>e.scrollWidth-e.clientWidth),0);
   await p.press('[data-pjtab=board]','ArrowRight');await p.keyboard.press('Enter');
   const active=p.locator('[data-flow-reader] select');
   await p.waitForSelector('.flow-node[data-reading]');
   assert.equal(await active.inputValue(),'t1');
   await p.click('#flowZoomFit');
   assert.ok(await p.locator('#pjFlowViewport').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1));
   await p.click('[data-neighbor="t2"]');
   assert.equal(await active.inputValue(),'t2');
   await p.click('#flowZoomOut');
   const zoom=await p.innerText('#flowZoomReset');
   await p.click('[data-flow-open]');await p.click('.drw-head [data-drw-close]');
   await p.click('[data-pjtab=board]');await p.click('[data-pjtab=flow]');
   await p.waitForSelector('.flow-node[data-reading]');
   assert.equal(await active.inputValue(),'t2');
   assert.equal(await p.innerText('#flowZoomReset'),zoom);
   assert.deepEqual(errors,[]);console.log('PASS project board and flow',width);
   await p.close();
  }
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
