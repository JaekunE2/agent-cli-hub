'use strict';
const find=require('./activate-find.cjs');
module.exports=async(p,f,row)=>{
 await p.mouse.move(0,0);
 const el=await find(f,row);
 if(!el)return {error:'not-found'};
 const search=await el.evaluate(e=>e.matches('[data-key=file-search]'));
 const local=await el.evaluate(require('./activate-observe.cjs'));
 p.signals.clear();
 await p.route('**/*',r=>{
  const req=r.request(),url=new URL(req.url());
  if(url.origin!==p.base){p.signals.add('external-blocked');return r.abort()}
  if(req.isNavigationRequest())p.signals.add('navigate');
  if(!['GET','HEAD'].includes(req.method())){
   p.signals.add('request');
   return r.fulfill({json:{ok:true,config:{},items:[],tasks:[]}});
  }
  return r.fallback();
 });
 const action=await require('./activate-input.cjs')(el,local,row.width===390);
 if(search){
  await f.locator('#cmdkOpt0 .cmdk-item-t').filter({hasText:'demo.js'}).waitFor();
  p.signals.add('file-found');
 }
 await p.waitForTimeout(350);
 let events=[];
 try{events=await f.evaluate(()=>window.afterState?.()||[])}
 catch(e){if(!p.signals.has('navigate'))throw e}
 const all=[...new Set([...events,...p.signals])];
 const ok=all.some(k=>['change','input','click','keydown','toggle','navigate','filepicker','dialog'].includes(k));
 return {action,events:all,ok};
};
