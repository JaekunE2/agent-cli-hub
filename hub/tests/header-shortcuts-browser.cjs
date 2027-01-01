'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
 const b=await chromium.launch({args:['--disable-gpu']});
 try{
  const p=await b.newPage({viewport:{width:1280,height:820}});
  p.setDefaultTimeout(6000);
  await p.route('**/api/apps',r=>r.fulfill({json:{apps:[{id:'ai-relay',aiRelay:true}]}}));
  await p.goto(app.url);
  await p.waitForFunction(()=>booted&&document.getElementById('aiChatDock'));
  const shortcut=p.locator('#topRightAppBtn');
  assert.equal(await shortcut.getAttribute('hidden'),'');
  await p.evaluate(()=>HUB_ADDONS.setChbook({displayName:'QA',launchUrl:'about:blank'}));
  await shortcut.waitFor();
  const quiet=()=>p.evaluate(()=>{
   const o=new MutationObserver(()=>{});
   for(const id of ['topRightAppBtn','aiChatDock','dotsFloat']){
    o.observe(document.getElementById(id),{attributes:true,childList:true});
   }
   for(let i=0;i<10;i++)window.dispatchEvent(new Event('resize'));
   const ids=o.takeRecords().map(x=>x.target.id);
   o.disconnect();
   return ids.reduce((a,id)=>(a[id]=(a[id]||0)+1,a),{});
  });
  for(const width of [1280,390,761]){
   await p.setViewportSize({width,height:720});
   await p.waitForFunction(id=>{
    const next=document.getElementById(id);
    const pickle=next.parentElement.querySelector('#pkFloat');
    return (pickle||next).previousElementSibling?.id==='topRightAppBtn';
   },width<=760?'mBtnNew':'btnSideNew');
   assert.deepEqual(await quiet(),{});
   await p.waitForFunction(m=>document.getElementById('aiChatDock')?.previousElementSibling?.id===
    (m?'mBrandHome':'brandHome'),width<=760);
  }
  const state=await p.evaluate(async()=>{
   const old=api,slow=Promise.withResolvers();
   api=(path,...args)=>path==='/api/chbook/config'?slow.promise:old(path,...args);
   const btn=document.getElementById('topRightAppBtn');
   btn.click();
   const pending=btn.getAttribute('aria-busy');
   applyRemoteUiPrefs({topRightApp:'none'},true);
   slow.resolve({launchUrl:'about:blank'});
   await new Promise(requestAnimationFrame);
   api=old;
   const panel=document.querySelector('#topAppFloat .taf-panel');
   return [pending,btn.hasAttribute('aria-busy'),panel.hidden,panel.querySelector('iframe').hasAttribute('src')];
  });
  assert.deepEqual(state,['true',false,true,false]);
  console.log('PASS docked shortcuts and stale popup');
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
