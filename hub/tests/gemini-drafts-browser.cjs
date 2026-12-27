'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const browser=await chromium.launch({args:['--disable-gpu']});
 const next=Promise.withResolvers(),failed=Promise.withResolvers();
 try{
  const p=await browser.newPage({viewport:{width:375,height:780},isMobile:true,hasTouch:true});
  const errors=[],sent=[];
  p.setDefaultTimeout(4800);
  p.on('pageerror',e=>errors.push(e.message));
  const chat={id:'gemini-fixture',account:'demo',model:'demo',cwd:'D:\\demo',messages:[]};
  await p.route('**/api/gemini-chat*',async r=>{
    const req=r.request();
    if(req.method()==='POST'){
      const {text}=req.postDataJSON();
      sent.push(text);
      if(text==='first')await next.promise;
      if(text==='second'){
        await failed.promise;
        return r.fulfill({status:503,json:{error:'test error'}});
      }
      chat.messages.push({role:'user',text},{role:'assistant',text:text+' ok'});
    }
    return r.fulfill({json:req.url().includes('account=')?{models:[]}:chat});
  });
  await p.goto(app.url);
  const open=()=>p.evaluate(id=>select({kind:'gemini',id}),chat.id);
  const field=p.locator('.chat-reply-in textarea');
  const send=p.locator('.chat-send-btn');
  await open();
  await field.fill('first');
  await field.press('Enter');
  await p.locator('.msg-pending').waitFor();
  assert.ok(await field.isEditable());
  assert.equal(await field.inputValue(),'');
  await field.fill('second');
  await p.evaluate(()=>select({kind:'home'}));
  await open();
  await p.locator('.msg-pending').waitFor();
  assert.ok(await send.isDisabled());
  assert.equal(await field.inputValue(),'second');
  next.resolve();
  await p.getByText('first ok',{exact:true}).waitFor();
  assert.equal(await field.inputValue(),'second');
  await field.press('Enter');
  await p.locator('.msg-pending').waitFor();
  await field.fill('third');
  failed.resolve();
  await p.getByText('test error',{exact:true}).waitFor();
  assert.equal(await field.inputValue(),'third');
  await field.fill('');
  await p.locator('[data-gemini-restore]').click();
  assert.equal(await field.inputValue(),'second');
  assert.deepEqual(sent,['first','second']);
  assert.deepEqual(errors,[]);
  console.log('PASS draft while waiting, resume and recover');
 }finally{next.resolve();failed.resolve();await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
