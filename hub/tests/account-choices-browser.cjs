'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright');
const id='00112233445566778899aabbccddeeff';
const hold={agent:'agy',id:'agyswap:demo@example.test',label:'Demo',googleLogin:true,
  standby:true,selectable:false,usable:true,best:true,plan:'Pro'};
const active={agent:'agy',id:'agyswap:main@example.test',label:'Team',googleLogin:true,active:true,usable:true};
const key={id,label:id}, candidates=[hold,active];
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{for(const width of [1280,390]){
  const p=await b.newPage({serviceWorkers:'block',viewport:{width,height:844},isMobile:width===390,hasTouch:width===390});
  p.setDefaultTimeout(5000);
  const errors=[],models=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await p.route('**/*',r=>{
   const u=new URL(r.request().url()),send=json=>r.fulfill({json});
   if(u.origin!==app.url)return r.abort();
   switch(u.pathname){
    case '/api/switch/candidates':return send({sourceAgent:'claude',candidates});
    case '/api/structured-chat':case '/api/projects/accounts':return send({chats:[],accounts:candidates});
    case '/api/gemini-chat':
     if(u.searchParams.has('account'))models.push(u.searchParams.get('account'));
     return send({chats:[],model:'demo',accounts:[...candidates,key],models:[]});
   }
   return r.continue();
  });
  await p.goto(app.url+'/?t=fixture');
  await p.waitForFunction(()=>booted);
  const find=s=>p.locator(s);
  await p.evaluate(()=>openSwitch('fixture'));
  const body=find('#swBody');
  assert.match(await body.innerText(),/Demo · Pro · Google 로그인 · 대기/);
  assert.doesNotMatch(await body.innerText(),/가장 여유|추천 ·|agyswap:/);
  assert(await find('#swGo').isDisabled());
  assert(await body.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await find('#swBody input[name=acc]:enabled').check();
  assert(await find('#swGo').isEnabled());
  await p.keyboard.press('Escape');
  await p.evaluate(preferredAccount=>viewStructuredChat({agent:'agy',preferredAccount}),hold.id);
  const start=find('[data-structured-start]');
  assert(await start.locator('button').isDisabled());
  await start.locator('[name=account]').selectOption(active.id);
  assert(await start.locator('button').isEnabled());
  await start.evaluate((f,account)=>openRunSettings({agent:'agy',account},f.querySelector('button'),f,()=>''),hold.id);
  const run=find('[data-local-run-settings]');
  assert(await run.locator('[type=submit]').isDisabled());
  await run.locator('[name=account]').selectOption(active.id);
  assert(await run.locator('[type=submit]').isEnabled());
  await p.keyboard.press('Escape');
  await p.evaluate(()=>viewGeminiChat({}));
  const keys=find('[data-gemini-account]');
  assert.equal(await keys.locator('option').count(),1);
  assert(!((await keys.textContent()).includes(id)));
  await find('[data-gemini-settings]').click();
  await find('[data-chat-acc] option[data-agent=agy]:disabled').waitFor({state:'attached'});
  assert.deepEqual(models,[id]);
  assert.deepEqual(errors,[]);
  console.log(width,'account choices OK');
 }}finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
