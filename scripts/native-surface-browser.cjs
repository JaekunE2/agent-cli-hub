'use strict';
const {devices}=require('../hub/node_modules/playwright');
module.exports=async({browser,base,relay,mobile,mode,get})=>{
  const tab=await browser.newPage(mobile?{...devices['Pixel 5'],serviceWorkers:relay?'block':'allow'}:{});
  if(mode==='pwa')await tab.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
  const problems=new Set();


  const origin=new URL(base).origin;
  await tab.routeWebSocket('**/*',w=>new URL(w.url()).host===new URL(base).host&&!relay?w.connectToServer():w.close());
  tab.on('pageerror',e=>problems.add(e.name));
  tab.on('response',r=>{
    if(r.status()>=400)problems.add(r.status()+' '+new URL(r.url()).pathname);
  });
  await tab.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url());
    if(url.origin!==origin)return r.abort();
    if(!relay)return r.continue();
    const u=url.pathname.replace(/^\/h\/chb-ui-test/,'')+url.search;
    try{
      await r.fulfill(await get(u,{},req.method(),'full',req.postDataBuffer()?.toString('base64')));
    }catch(e){
      if(!tab.isClosed())problems.add('relay '+url.pathname+' '+e.name);
      await r.abort().catch(()=>{});
    }
  });
  return {tab,problems};
};
