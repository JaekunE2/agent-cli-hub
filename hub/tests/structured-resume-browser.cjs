'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const chat={id:'chat-22aabbcc-1234-1234-1234-123456789abc',agent:'codex',account:'demo',cwd:'D:\\demo',
    deliveryReceipts:true,revision:0,messages:[],status:'idle',partial:''};
  const gate=Promise.withResolvers(),posts=[];
  let received;
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async(u,req,res)=>{
    if(u.pathname!=='/api/structured-chat')return;
    const send=(status,data)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(data));
    if(req.method==='POST'){
      const body=await require('node:stream/consumers').json(req);
      posts.push(body.action);
      if(body.action==='receipt'){
        if(body.deliveryId!==received)return send(409,{error:'missing'});
      }else{
        await gate.promise;
        received=body.deliveryId;
        chat.messages=[{role:'user',text:body.text},{role:'assistant',text:'accepted'}];
        chat.status='done';chat.revision=2;
      }
    }
    return send(200,chat);
  });
  const b=await chromium.launch({args:['--disable-gpu']});
  try{
    const p=await b.newPage({viewport:{width:375,height:780},isMobile:true,hasTouch:true});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(5000);
    await p.goto(app.url);
    const open=()=>p.evaluate(id=>select({kind:'structured',id}),chat.id);
    await open();
    const input=p.locator('textarea[aria-label="메시지"]');
    await input.fill('one');
    const writing=p.waitForRequest(r=>r.url().includes('/api/structured-chat')&&r.method()==='POST');
    await input.press('Enter');
    await writing;
    await p.evaluate(()=>select({kind:'home'}));
    const early=p.waitForResponse(r=>r.url().includes('api/structured-chat')&&r.status()===409);
    await open();
    await input.fill('next');
    await early;
    gate.resolve();
    await p.getByText('accepted',{exact:true}).waitFor();
    assert.equal(await input.inputValue(),'next');
    assert.equal(posts.filter(x=>x==='send').length,1);
    assert.equal(await p.locator('[data-structured-row]').count(),2);
    await p.evaluate(()=>select({kind:'home'}));
    await open();
    assert.equal(await input.inputValue(),'next');
    assert.deepEqual(errors,[]);
    console.log('PASS delayed acceptance across navigation',posts);
  }finally{gate.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
