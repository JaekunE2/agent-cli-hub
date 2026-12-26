'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fixture=require('./terminal-viewer-fixture');
(async()=>{
 const b=await chromium.launch({args:['--disable-gpu']});
 const f=await fixture('stall');
 const {wire,t,slow,dock}=f;
 try{
  const p=await b.newPage({viewport:{width:390,height:815},isMobile:true});
  const errors=[],polls=[];
  p.setDefaultTimeout(6000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{
   if(r.method()==='GET'&&r.url().includes('/api/term/stream?'))polls.push(r.url());
  });
  await p.addInitScript(()=>{
   const timeout=window.setTimeout;
   window.setTimeout=(fn,ms,...args)=>timeout(fn,ms===10000?1700:ms,...args);
  });
  await p.goto(f.app.url+'/?open=t:2&tab=screen');
  await p.locator('.xterm-rows').filter({hasText:'ready'}).waitFor();
  const [ws]=t.clients,send=ws.send.bind(ws);
  ws.send=raw=>{if(JSON.parse(raw).type!=='input-ack')send(raw)};
  const raw=p.locator('.xterm-helper-textarea'),draft=p.locator('#tin');
  if(!await draft.isVisible())await p.click('#tDockToggle');
  slow.resolve();dock.resolve();
  await raw.press('a');
  await draft.fill('keep');
  await draft.press('Enter');
  await raw.press('Enter');
  const checking=p.getByText('이전 입력 접수 확인 중',{exact:true});
  await checking.waitFor();
  const wait=async check=>{
   for(let i=0;i<90&&!check();i++)await p.waitForTimeout(35);
   assert.ok(check());
  };
  await wait(()=>polls.length>0);
  await p.locator('#tsend:enabled').waitFor();
  await p.locator('#termConnectionStatus').waitFor({state:'hidden'});
  assert.equal(await draft.inputValue(),'keep');
  assert.deepEqual(wire,['a']);
  await raw.press('x');
  await wait(()=>wire.includes('x'));
  assert.deepEqual(wire,['a','x']);
  assert.deepEqual(errors,[]);
  console.log('PASS lost WebSocket acknowledgement preserves the draft, HTTP takes new input only');
 }finally{await b.close();await f.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
