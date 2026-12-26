'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 const gate=Promise.withResolvers();
 try{
  const p=await b.newPage({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
  p.setDefaultTimeout(4500);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/api/structured-chat?*',async r=>{
   const req=r.request(),id=new URL(req.url()).searchParams.get('id');
   const messages=[{role:'assistant',text:'original'}];
   if(req.method()==='POST'){
    await gate.promise;
    messages.push({role:'user',text:'sent'});
   }
   return r.fulfill({json:{id,agent:'codex',cwd:'D:\\demo',revision:messages.length,
     messages,status:'done',partial:'',messageReferences:true}});
  });
  await p.route('**/api/upload?*',r=>r.fulfill({json:{path:'D:/uploads/test.txt'}}));
  await p.goto(app.url);
  const go=id=>p.evaluate(id=>select({kind:'structured',id}),id);
  const input=p.locator('textarea[aria-label="메시지"]');
  const chips=p.locator('[data-att-ready],[data-structured-quote]:visible');
  await go('chat-a');
  await p.locator('[data-msg-action="quote"]').first().click();
  const writes=await input.evaluate(el=>{
   let n=0;
   const save=Storage.prototype.setItem;
   Storage.prototype.setItem=function(k,v){if(k.endsWith('.draft.chat-a'))n++;return save.call(this,k,v)};
   for(const c of 'draft'){el.value+=c;el.dispatchEvent(new Event('input'))}
   Storage.prototype.setItem=save;
   return n;
  });
  assert.equal(writes,0);
  await p.locator('.chat-comp-host .fpick').setInputFiles({name:'test.txt',mimeType:'text/plain',buffer:Buffer.from('ok')});
  await p.waitForSelector('[data-att-ready]');
  assert.equal(await chips.count(),2);
  await go('chat-b');
  assert.equal(await chips.count(),0);
  await go('chat-a');
  assert.equal(await input.inputValue(),'draft');
  assert.equal(await chips.count(),2);
  const writing=p.waitForRequest(r=>r.url().includes('/api/structured-chat')&&r.method()==='POST');
  await input.press('Enter');
  const sent=(await writing).postDataJSON();
  assert.equal(sent.quote.text,'original');
  assert.match(sent.text,/test\.txt draft/);
  await input.fill('new text');
  await go('chat-b');
  gate.resolve();
  await p.waitForFunction(()=>promptHistoryList('chat-a')[0]==='draft');
  await go('chat-a');
  assert.equal(await chips.count(),0);
  assert.equal(await input.inputValue(),'new text');
  assert.deepEqual(errors,[]);
  console.log('PASS structured draft ownership');
 }finally{gate.resolve();await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
