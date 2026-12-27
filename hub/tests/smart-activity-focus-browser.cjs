'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  for(const width of [360,1366]){
   const p=await b.newPage({viewport:{width,height:800}});
   await p.goto(app.url);
   await p.waitForFunction(()=>booted);
   const result=await p.evaluate(()=>{
     const pane=document.querySelector('#view');
     pane.innerHTML='<section class="chat-progress-host"></section>';
     const host=pane.firstChild,view=createProgressView(host);
     const startedAt=Date.now()-12e5;
     const history=Array.from({length:80},(_,i)=>({at:startedAt+i*15000,percent:i+1,message:'[Build] check '+i}));
     const row={history,requestId:'one',startedAt,status:'running',percent:80,message:history.at(-1).message,
       activity:{checks:[{failed:true}]}};
     const paint=()=>view.paint({enabled:true,key:'active',currentId:row.requestId,recent:[structuredClone(row)]});
     paint();
     host.querySelector('button').click();
     const btn=host.querySelector('[data-action="checks"]');
     btn.focus();
     let phases=0,lists=0,clicked;
     const phase=progressPhase,timeline=progressTimeline;
     progressPhase=(...args)=>{phases++;return phase(...args)};
     progressTimeline=(...args)=>{lists++;return timeline(...args)};
     window.smartActions=(current,turn,action)=>{clicked=[current.requestId,current.tools,action]};
     for(let i=0;i<10;i++){
       row.tools=i+1;
       row.activityAt=Date.now();
       paint();
     }
     const stable=[document.activeElement===btn,lists,phases];
     btn.click();
     row.activity.checks.push({failed:true});
     history.at(-1).message=row.message='[Test] changed';
     paint();
     const edited=[btn.textContent.includes('2'),host.querySelector('ol li').textContent.includes('changed')];
     Object.assign(row,{requestId:'next',channel:'goal',history:[],message:'',percent:null});
     paint();
     const tag=host.querySelector('.smart-note .smart-tag');
     return {stable,edited,clicked,replaced:!btn.isConnected,cleared:!tag.dataset.phase&&!tag.textContent};
   });
   assert.deepEqual(result.stable.slice(0,2),[true,0]);
   assert.ok(result.stable[2]<=10);
   assert.deepEqual(result.clicked,['one',10,'checks']);
   assert.deepEqual(result.edited,[true,true]);
   assert.ok(result.replaced);
   assert.ok(result.cleared);
   console.log('PASS SMART focus and activity-only updates',width);
   await p.close();
  }
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
