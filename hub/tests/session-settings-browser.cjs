'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

async function check(browser,url,width) {
  const p=await browser.newPage({viewport:{width,height:844},hasTouch:true,serviceWorkers:'block'});
  p.setDefaultTimeout(6500);
  const errors=[], switches=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error') errors.push(m.text())});
  const term={id:'2',startedAt:123,agent:'codex',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002',
    exited:null,account:{id:'demo'},model:'one',effort:'high'};
  const models=['one','two'].map(id=>({id,label:id,efforts:['high','low']}));
  const {promise,resolve}=Promise.withResolvers();
  await p.route('**/api/**',async r=>{
    const send=json=>r.fulfill({json});
    switch(new URL(r.request().url()).pathname) {
      case '/api/overview':return send({terms:[term],live:[],consoles:[]});
      case '/api/projects/cli-options':return send({options:{codex:{models}}});
      case '/api/switch/candidates':await promise;return send({candidates:[{id:'demo',agent:'codex',label:'Demo'}]});
      case '/api/switch':{
        switches.push(r.request().postDataJSON());
        resolve();
        const {exited,...result}=term;
        return send({ok:true,existing:true,term:{...result,model:'two',effort:'low'}});
      }
      case '/api/term/read':return send({...term,ok:true});
      case '/api/usage/accounts':return send({accounts:[]});
      default:return r.continue();
    }
  });
  await p.goto(url+'/?open=t:2&tab=chat');
  await p.locator('[data-chat-prompt]:visible').waitFor();
  const gear=p.locator('[data-chat-settings]');
  if(await gear.isVisible())await gear.press('Enter');
  else {
    await p.tap('[data-chat-tools]');
    await p.getByRole('menuitem',{name:'실행 설정'}).tap();
  }
  const add=p.locator('[data-chat-add-account]');
  await add.waitFor();
  assert.ok(await add.evaluate(b=>b.parentElement.scrollWidth<=b.parentElement.clientWidth+1));
  if(width===390)await add.tap();else await add.press('Enter');
  await p.locator('.ac-add[open] #acProvider').waitFor();
  assert.equal(await p.inputValue('#acProvider'),'codex');
  await p.keyboard.press('Escape');
  await p.selectOption('[data-chat-model-pick]','two');
  await p.selectOption('[data-chat-effort]','low');
  await p.click('[data-chat-apply]');
  await p.getByText(/two · low 설정으로 세션을 연결했습니다/).waitFor();
  assert.deepEqual(switches.map(x=>[x.account,x.keepAccount,x.model,x.effort]),[['demo',true,'two','low']]);
  assert.deepEqual(errors,[]);
  await p.close();
  console.log('PASS add account and apply while candidates pending',width);
}
(async()=>{
  const app=await fixture({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try{for(const width of [1280,390])await check(browser,app.url,width)}
  finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
