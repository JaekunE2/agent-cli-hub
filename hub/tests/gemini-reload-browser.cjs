'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 const late=Promise.withResolvers();
 try {
  const p=await b.newPage();
  p.setDefaultTimeout(4500);
  const errors=[];
  let posts=0;
  p.on('pageerror',e=>errors.push(e.message));
  const chat={id:'gemini-aaaaaaaa-bbbb-cccc-dddd-000000000001',account:'demo',model:'demo',cwd:'D:\\demo',messages:[]};
  await p.route('**/api/gemini-chat*',async r=>{
    const req=r.request();
    if(req.method()==='POST'){
      posts++;
      await late.promise;
      return r.fulfill({status:503,json:{error:'interrupted'}}).catch(()=>{});
    }
    return r.fulfill({json:req.url().includes('account=')?{models:[]}:chat});
  });
  await p.goto(app.url);
  const open=()=>p.evaluate(id=>select({kind:'gemini',id}),chat.id);
  const field=p.locator('.chat-reply-in textarea');
  await open();
  await field.fill('unconfirmed');
  const writing=p.waitForRequest(r=>r.url().includes('gemini-chat')&&r.method()==='POST');
  await field.press('Enter');
  await writing;
  await p.evaluate(()=>select({kind:'home'}));
  await open();
  assert.equal(await field.inputValue(),'');
  await p.evaluate(()=>select({kind:'home'}));
  await p.reload();
  await open();
  assert.equal(await field.inputValue(),'unconfirmed');
  assert.equal(posts,1);
  assert.deepEqual(errors,[]);
  console.log('PASS unconfirmed text retained across reload without replay');
 }finally{late.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
