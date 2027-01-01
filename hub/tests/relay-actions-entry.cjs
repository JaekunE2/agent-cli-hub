'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const seed=(dir,alias=false)=>{
  const app={id:alias?'store-relay':'ai-relay',type:'url',entryUrl:'http://127.0.0.1:4792/'};
  if(alias)app.storeSource={manifestId:'ai-relay'};
  const ordinary={id:'ordinary',type:'url',entryUrl:'http://127.0.0.1:43890/'};
  fs.writeFileSync(path.join(dir,'data/apps.json'),JSON.stringify({apps:[app,ordinary]}));
};
require('./phase-fixture.cjs')(seed,async fixture=>{
  const {dir,open,server}=fixture;
  await require('./relay-actions-entry-app.cjs')(fixture);
  for(const width of [1280,390]){
    if(width===390)seed(dir,true);
    const origins=[],calls=[],base='http://127.0.0.1:'+server.port;
    const page=await open(width,p=>require('./relay-actions-entry-api.cjs')(p,base,calls,origins),width===390);
    const q=s=>page.locator(s);
    const pane=k=>q('#dotsFloat [data-pane='+k+']');
    const child=title=>page.frameLocator('#dotsFloat iframe[title="'+title+'"]');
    const hit=el=>el[width===390?'tap':'click']();
    await page.waitForFunction(()=>typeof openRelayFloat==='function');
    await page.evaluate(()=>openRelayFloat('dot'));
    await hit(pane('integrated'));
    async function reload(frame,menus){
      await frame.owner().evaluate(f=>new Promise(resolve=>{
        f.addEventListener('load',()=>resolve(),{once:true});
        f.contentWindow.location.reload();
      }));
      await frame.locator('#flowAllowed input:checked').first().waitFor({state:'attached'});
      a.equal(await frame.locator('nav [role=tab]:not([hidden])').count(),menus);
    }
    const ctx={page,q,pane,hit,child,calls,reload};
    await require('./relay-actions-entry-team.cjs')(ctx);
    await require('./relay-actions-entry-tabs.cjs')(ctx);
    a.deepEqual(origins,[]);
    a.equal(page.context().pages().length,1);
    a.ok(calls.some(x=>x.action==='mission'));
    a.ok(calls.every(x=>['integrated','direct','mission'].includes(x.action)));
    await page.close();
    console.log('PASS native team, policy, recovery, dock, keyboard, isolation',width);
  }
}).catch(e=>{console.error(e.message.split('?')[0].slice(0,440),e.stack?.match(/relay-actions-entry[-a-z]*\.cjs:\d+/)?.[0]);process.exitCode=1});
