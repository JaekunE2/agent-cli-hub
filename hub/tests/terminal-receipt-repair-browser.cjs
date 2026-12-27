'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const b=await chromium.launch({args:['--disable-gpu']});
  try {
    const p=await b.newPage();
    await p.goto(app.url+'/?t=fixture');
    await p.waitForFunction(()=>booted);
    for(const action of ['new','send','uncertain']){
      const launch=action!=='send',writes=[],reads=[];
      const url='**/api/term/'+(launch?'new':'send');
      const receipt='**/api/term/'+(launch?'launch':'delivery');
      const accepted={ok:true,id:9};
      await p.route(url,r=>{
        writes.push(r.request().postData());
        return r.fulfill(reads.length?{json:accepted}:{status:503,body:''});
      });
      await p.route(receipt,r=>{
        reads.push(r.request().postData());
        if(action==='uncertain' && reads.length===3)return r.fulfill({json:accepted});
        return r.fulfill({status:409,json:{code:action==='uncertain'?'DELIVERY_UNKNOWN':'DELIVERY_MISSING'}});
      });
      const result=await p.evaluate(launch=>{
        Object.assign(state.features,{deliveryReceipts:true,launchReceipts:true,deliveryLookup:true});
        return api('/api/term/'+(launch?'new':'send'),{method:'POST',body:launch?
          {agent:'codex'}:{id:'2',text:'fixture',expectedStartedAt:123,submit:true}});
      },launch);
      assert.deepEqual(result,accepted);
      assert.equal(writes.length,action==='uncertain'?1:2);
      assert.equal(reads.length,action==='uncertain'?3:2);
      assert.equal(new Set([...writes,...reads]).size,1);
      assert.ok(JSON.parse(writes[0])[launch?'launchId':'deliveryId']);
      await p.unroute(url);
      await p.unroute(receipt);
    }
    for (const [stamp,sessionId,match] of [[123,'A',true],[456,'A',false],[123,'B',false],[123,null,false]]) {
      const writes=[];
      await p.route('**/api/term/send',r=>{
        writes.push(r.request().postData());
        return r.fulfill(writes.length>1?{json:{ok:true}}:
          {status:404,json:{ok:false,code:'TERMINAL_EXITED',delivery:'not-sent'}});
      });
      await p.route('**/api/term/read?id=2&lines=1&expectedStartedAt=123&expectedSessionId=A',r=>r.fulfill({json:{ok:true,id:'2',startedAt:stamp,sessionId,exited:null}}));
      const result=await p.evaluate(()=>api('/api/term/send',{method:'POST',body:{
        id:'2',text:'fixture',expectedStartedAt:123,expectedSessionId:'A',submit:true}}));
      assert.equal(result.ok,match);
      assert.equal(writes.length,match?2:1);
      assert.equal(new Set(writes).size,1);
      await p.unroute('**/api/term/send');
      await p.unroute('**/api/term/read?id=2&lines=1&expectedStartedAt=123&expectedSessionId=A');
    }
    console.log('PASS same-id recovery, lookup only when uncertain, refuse a replacement PTY');
  } finally {await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
