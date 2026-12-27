'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  let targets=0;
  const calls=[],errors=[];
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    const json=d=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(d));return true;};
    if(url.pathname==='/api/overview')return json({terms:[
      {id:'2',cwd:'D:/start',startedAt:42,agent:'codex',exited:null}
    ],consoles:[],live:[],features:{gitTargetReview:true}});
    if(url.pathname==='/api/git/target'){targets++;return json({cwd:'D:/start',revision:0});}
    if(url.pathname==='/api/git/review'){
      calls.push(url);
      await new Promise(r=>setTimeout(r,90));
      return json({ok:true,target:{cwd:'D:/picked',revision:3,start:'D:/start'},root:'D:/picked',
        branch:'demo-branch',staged:[],unstaged:[],untracked:[],commits:[]});
    }
  });
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await browser.newPage({viewport:{width:390,height:800}});
    p.setDefaultTimeout(6000);
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>{window.HUB_RELAY=true;});
    await p.goto(app.url+'/?open=t:2&tab=chat');
    await p.waitForFunction(()=>booted&&state.terms.length);
    await p.evaluate(()=>mountGitReviewPanel(document.querySelector('#view'),{cwd:'D:/start',compact:true}));
    await p.waitForSelector('[data-gr-refresh]');
    assert.equal(calls.length,1);
    assert.equal(calls[0].searchParams.get('resolveStarted'),'42');
    assert.equal(calls[0].searchParams.get('ownerTerm'),'2');
    await p.click('[data-gr-refresh]');
    await p.waitForTimeout(300);
    assert.equal(calls.length,2);
    assert.equal(calls[1].searchParams.get('resolveStarted'),'42');
    assert.equal(targets,0);
    assert.ok(await p.evaluate(async()=>{
      const get=()=>api('/api/git/review?view=changes&cwd=D:/picked');
      const [a,b]=await Promise.all([get(),get()]);
      a.target.revision=4;
      return b.target.revision===3;
    }));
    assert.equal(calls.length,3);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
