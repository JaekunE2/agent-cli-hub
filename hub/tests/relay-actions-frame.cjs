'use strict';
const assert=require('node:assert/strict'),path=require('node:path');
const assets=path.resolve(__dirname,'../../apps/ai-relay');

module.exports=async({open,server},app,width,theme)=>{
  const mobile=width===390,base='http://127.0.0.1:'+server.port;
  const root='/app-ai-relay/mock/';
  const page=await open(width,async p=>{
    await p.route(base+'/api/dots/app**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html>'}));
    await p.route(base+root+'**',async r=>{
      const file=new URL(r.request().url()).pathname.slice(root.length);
      if(file==='api'){
        const json=await app.api(r.request());
        return r.fulfill({json,status:json.error?400:200});
      }
      if(file==='muse/')return r.fulfill({contentType:'text/html',body:'<!doctype html>'});
      assert.match(file,/^(?:[\w-]+\.(?:css|js|webp))?$/);
      return r.fulfill({path:path.join(assets,file==='client.js'?'admin.js':file||'index.html')});
    });
    await p.route(/\/api\/(?:term\/send|transcript\/sidechat|dots\/send|plugins\/pickle\/add)\b/,r=>{
      app.actions.push('unexpected');
      return r.abort();
    });
  },mobile);
  await page.evaluate(({theme,root})=>{
    applyTheme(theme);
    applyStyle('sakuga');
    window.pickleChat={read:async()=>[],attach(){},subscribe:()=>()=>{}};
    window.hubPickleStatus=async()=>({health:'합성 상태',limit:3});
    const f=document.createElement('iframe');
    f.id='relayTest';
    f.src=root;
    f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;z-index:10000';
    document.body.append(f);
  },{theme,root});
  const frame=page.frameLocator('#relayTest'),q=s=>frame.locator(s);
  const hit=s=>q(s)[mobile?'tap':'click']();
  async function reload(tab='#integratedTab'){
    await Promise.all([page.waitForEvent('framenavigated',f=>f.url()===base+root),
      q('body').evaluate(()=>location.reload())]);
    await q('#status').getByText('꺼짐',{exact:true}).waitFor({state:'attached'});
    await hit(tab);
    if(tab==='#integratedTab')await q('#flowAllowed input:checked').first().waitFor({state:'attached'});
  }
  await hit('#integratedTab');
  await q('#flowAllowed input:checked').first().waitFor({state:'attached'});
  return {page,q,hit,reload,app,base};
};
