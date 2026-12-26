'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},null,{language:'en'});
 const browser=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const width of [360,1280]){
   const p=await browser.newPage({viewport:{width,height:720}});
   p.setDefaultTimeout(6000);
   await p.route('**/api/hud-control',r=>r.fulfill({json:{controls:[]}}));
   await p.route('**/app-signal-hud/fixture/sim',r=>r.fulfill({contentType:'text/html',
    body:'<form id="write"><input id="draft"><button id="send">Send</button></form>'}));
   await p.goto(app.url+'/?t=fixture');
   const result=await p.evaluate(async()=>{
     const pc=document.createElement('iframe');
     pc.src='/app-signal-hud/fixture/sim';
     document.body.append(pc);
     mountHudControls(pc);
     await new Promise(r=>pc.addEventListener('load',r,{once:true}));
     const doc=pc.contentDocument;
     const form=doc.getElementById('write'),input=doc.getElementById('draft');
     const lookup=hudWorkPeriod;
     const opened=[];
     let queries=0,sends=0;
     hudWorkPeriod=(...args)=>{queries++;return lookup(...args)};
     openHudWork=(_,period)=>opened.push(period);
     form.addEventListener('submit',e=>{e.preventDefault();sends++});
     const type=value=>{
       input.value=value;
       input.dispatchEvent(new Event('input',{bubbles:true}));
     };
     type('허브 어제 업무 요약');
     form.requestSubmit();
     const count=queries;
     for(let i=0;i<80;i++)type('그럼 어제는 몇 건이었어?'.repeat(i+1));
     type('그럼 총 몇 건이야?');
     const before=queries;
     const now=Date.now();
     Date.now=()=>now+301000;
     form.requestSubmit();
     type('다음 주 계획을 작성해 줘');
     form.requestSubmit();
     const mode=doc.createElement('input');
     mode.id='cliMode';
     mode.value='codex';
     form.append(mode);
     type('허브 오늘 업무 요약');
     form.requestSubmit();
     const initial={count,before,queries,sends,opened:[...opened]};
     // A destination change after typing cannot turn a HUD lookup into a command.
     const switchAfterTyping=q=>{
       mode.value='';
       type(q);
       mode.value='codex';
       form.requestSubmit();
     };
     switchAfterTyping('허브 질문 대기 시간은?');
     switchAfterTyping('그럼 10분 이하인 건 몇 건이야?');
     switchAfterTyping('그중 시간 미확인은 몇 개야?');
     const protectedDrafts={sends,opened:opened.slice(initial.opened.length)};
     for(const q of ['허브 평균 대기 시간은?','허브 승인 대기 시간 평균은 몇 분이야?',
       '허브 최소 대기 시간은 몇 분이야?','허브 대기 시간 중앙값은 얼마야?','그럼 평균 대기 시간은?',
       '허브 평균 대기 시간과 중앙값 알려줘','허브 대기 시간 통계를 보여 줘','허브 평균 대기 시간이랑 최단 대기는?',
       '허브 대기 시간 평균이랑 중앙값이 어떻게 되나요?','허브 대기 시간 평균이랑 최장 대기 시간은?','허브 대기 시간 최장과 최단은?',
       '허브 대기 시간 평균과 중앙값이 궁금해','허브 대기 시간 평균과 표준편차도 알려줘']){
       switchAfterTyping(q);
       form.requestSubmit();
       if(input.value!==q||sends!==2||opened.length!==initial.opened.length+3)
         throw Error('Unsupported wait statistic left the draft');
     }
     switchAfterTyping('코덱스: 테스트 계획을 작성해 줘');
     return {initial,protectedDrafts,sends};
   });
   assert.deepEqual(result.initial,{count:1,before:1,queries:3,sends:2,opened:['yesterday','yesterday']});
   assert.deepEqual(result.protectedDrafts,{sends:2,opened:['questionTime','threshold.question.le.10','unknown.question']});
   assert.equal(result.sends,3);
   console.log('PASS HUD draft and delayed follow-up',width);
   await p.close();
  }
 }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
