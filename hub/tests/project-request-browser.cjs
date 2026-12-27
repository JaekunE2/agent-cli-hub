'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{
    const page=await browser.newPage({viewport:{width:360,height:800}});
    await require('./ui-catalog/mock.cjs')(page,app.url,'light');
    const calls=new Map();
    const handler=async(path,url,req,res,body,send)=>{
      calls.set(path,1+(calls.get(path)||0));
      assert.equal((await body()).projectId,'example');
      await new Promise(r=>setTimeout(r,500));
      if(path.endsWith('leader'))return send(res,409,{error:'changed',delivery:'not-sent'});
      send(res,200,{ok:true,path});
    };
    const jobs=require('../project-requests')({},{handleProjectRoutes:handler},{handleSessionRoutes:handler});
    await page.route('**/api/projects/*?receipt=*',async r=>{
      const url=new URL(r.request().url());
      const req=r.request();
      let response;
      await jobs(url.pathname,url,{method:req.method()},null,async()=>req.postDataJSON(),
        (_,status,json)=>response={status,json},()=>true);
      if(!url.searchParams.has('lookup'))return r.abort();
      return r.fulfill(response);
    });
    const results=await page.evaluate(async()=>{
      window.HUB_RELAY=true;
      state.features.projectRequests=true;
      return Promise.all(['start','plan','leader','subtasks'].map(action=>
        api('/api/projects/'+action,{method:'POST',body:{projectId:'example'},requireOk:true})
        .catch(e=>({error:e.message,status:e.status,delivery:e.delivery}))));
    });
    assert.equal(calls.size,4);
    assert.ok([...calls.values()].every(n=>n===1));
    assert.deepEqual(results[2],{error:'changed',status:409,delivery:'not-sent'});
    for(const index of [0,1,3])assert.ok(results[index].ok);
    console.log('PASS dropped acknowledgements, single execution, success and error delivery');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
