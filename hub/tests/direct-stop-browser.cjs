'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
const {setTimeout:delay}=require('node:timers/promises');

(async()=>{
  const stopped=[],received=[];
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    if(!url.pathname.startsWith('/api/transcript/sidechat'))return false;
    let text='';
    for await(const data of req)text+=data;
    const body=JSON.parse(text);
    if(url.pathname.endsWith('/cancel')){
      stopped.push(body.jobId);
      if(body.jobId==='denied')res.statusCode=503;
      res.end('{"ok":true}');
      return true;
    }
    const jobId=body.question;
    received.push(jobId);
    if(jobId==='early')await delay(750);
    res.writeHead(200,{'content-type':'text/event-stream'});
    res.write(`event: meta\ndata: ${JSON.stringify({jobId})}\n\n`);
    await delay(200);
    res.end('event: done\ndata: {"ok":true,"reply":"late"}\n\n');
    return true;
  });
  const b=await chromium.launch();
  try{
    const p=await b.newPage();
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(app.url);
    await p.waitForFunction(()=>booted);
    for(const question of ['early','active','denied']){
      await p.evaluate(question=>{
        const ac=window.currentRequest=new AbortController();
        window.finished=HUB_DIRECT_CLI.streamSidechat({question},{
          signal:ac.signal,onMeta:()=>ac.abort()
        }).then(r=>r.reply,e=>e.name);
      },question);
      for(let i=0;i<80&&!received.includes(question);i++)await delay(25);
      assert.ok(received.includes(question));
      if(question==='early')await p.evaluate(()=>currentRequest.abort());
      assert.equal(await p.evaluate(()=>finished),'AbortError');
      for(let i=0;i<100&&!stopped.includes(question);i++)await delay(25);
      assert.ok(stopped.includes(question),'cancel missing for '+question);
    }
    assert.deepEqual(stopped,['early','active','denied']);
    await p.getByText('중단 요청 실패',{exact:true}).first().waitFor({timeout:3000});
    const stoppedHtml=await p.evaluate(()=>HUB_DIRECT_CLI.renderGroup([{
      id:'dc-1',agent:'codex',status:'error',cancelled:true,reply:'partial',error:'요청이 중단되었습니다.'
    }]));
    assert.match(stoppedHtml,/작업 중단/);
    assert.doesNotMatch(stoppedHtml,/data-direct-apply|chat-working-pill/);
    assert.deepEqual(errors,[]);
    console.log('PASS early and active cancellation reach the originating job exactly once');
  }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
