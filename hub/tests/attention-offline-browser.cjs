'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const ctx=await b.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
    ctx.setDefaultTimeout(5000);
    const ids=['a','b','c'].map(c=>c.repeat(64)),sent=[];
    const attention=ids.map((ackId,i)=>({kind:'recent',id:String(i),title:'Alert '+i,ackId}));
    attention.push({kind:'structured',id:'question',title:'Input'});
    await ctx.route('**/api/overview*',r=>r.fulfill({json:{terms:[],attention}}));
    await ctx.route('**/api/attention/seen',r=>{
      sent.push(...r.request().postDataJSON().ids);
      return r.fulfill({json:{ok:true}});
    });
    const open=async()=>{
      const p=await ctx.newPage();
      await p.goto(app.url);
      await p.waitForFunction(()=>booted&&state.attention.length===4);
      return p;
    };
    const left=await open(),right=await open();
    await ctx.setOffline(true);
    await left.waitForFunction(()=>navigator.onLine===false);
    const ack=(p,i)=>p.evaluate(index=>acknowledgeAttention(state.attention[index]),i);
    await ack(left,0);
    await ack(right,1);
    const remaining=p=>p.evaluate(()=>attentionItems().attention.map(i=>i.id));
    for(const p of [left,right]) await p.waitForFunction(()=>attentionItems().attention.length===1);
    assert.deepEqual(await remaining(left),['2']);
    assert.deepEqual(sent,[]);
    await ctx.setOffline(false);
    for(const p of [left,right])await p.waitForFunction(()=>!pendingReads.size);
    assert.deepEqual(sent.slice().sort(),ids.slice(0,2));
    await left.evaluate(id=>receiveAlertReads({ids:[id]}),ids[2]);
    await right.waitForFunction(()=>!attentionItems().attention.length);
    assert.equal(await right.evaluate(()=>attentionItems().replies.length),1);
    assert.deepEqual(await left.evaluate(()=>[...loadAckAttention(attentionStore)].sort()),ids);
    const count=sent.length;
    await left.evaluate(id=>{
      for(let i=0;i<10;i++)syncAlertReads([{ackId:id}]);
    },ids[2]);
    assert.equal(await left.evaluate(()=>pendingReads.size),0);
    assert.equal(sent.length,count);
    console.log('PASS offline reads merge between mobile tabs and resume without hiding live questions');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
