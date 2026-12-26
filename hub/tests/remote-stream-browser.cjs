'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {subscribe,status}=require('../sidechat-feed');
(async()=>{
  let job,posts=0,polls=0;
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
    const send=(code,value)=>{res.writeHead(code,{'content-type':'application/json'});res.end(JSON.stringify(value));return true;};
    if(u.pathname==='/api/transcript/sidechat/status'){
      polls++;
      assert.equal(u.searchParams.get('jobId'),job.id);
      return send(200,status(job));
    }
    if(u.pathname!=='/api/transcript/sidechat')return false;
    let raw='';
    for await(const d of req)raw+=d;
    assert.equal(JSON.parse(raw).transport,'socket');
    job={id:String(++posts),startedAt:Date.now(),reply:'첫 글',status:'running',socketFeed:new Set()};
    return send(202,{transport:'socket',jobId:job.id});
  },{handleUpgrade(req,sock,head){
    const url=new URL(req.url,'http://localhost');
    if(url.pathname!=='/ws/sidechat')return false;
    assert.equal(url.searchParams.get('jobId'),job.id);
    app.ws.handleUpgrade(req,sock,head,ws=>{job.ws=ws;subscribe(job,ws);});
    return true;
  }});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for(const width of [390,1200]){
      const p=await browser.newPage({viewport:{width,height:750}});
      p.setDefaultTimeout(5500);
      await p.goto(app.url);
      await p.evaluate(()=>{
        window.HUB_RELAY=true;
        window.txt='';
        window.result=HUB_DIRECT_CLI.streamSidechat({question:'test'},{onDelta:s=>window.txt+=s});
      });
      await p.waitForFunction(()=>txt==='첫 글');
      job.reply+=' 😀';
      job.socketFeed.forEach(fn=>fn());
      await p.waitForFunction(()=>txt==='첫 글 😀');
      if(width===390) job.ws.close();
      job.reply+=' 완료';
      job.mainReview='queued';
      job.status='done';
      job.socketFeed.forEach(fn=>fn());
      const final=await p.evaluate(()=>result);
      assert.equal(final.reply,job.reply);
      assert.equal(final.mainReview,'queued');
      if(width===390) assert.equal(await p.evaluate(()=>txt),job.reply);
      assert.equal(job.socketFeed.size,0);
      await p.close();
    }
    assert.equal(posts,2);
    assert.equal(polls,1);
    console.log('PASS relay partial responses and dropped socket without resubmission');
  }finally{await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
