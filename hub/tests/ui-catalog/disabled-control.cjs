'use strict';
const find=require('./activate-find.cjs');
module.exports=async(p,f,row)=>{
 const el=await find(f,row);
 if(!el)return {error:'not-found'};
 const box=await el.boundingBox();
 if(!box)return {error:'not-visible'};
 const native=await el.evaluate(e=>e.matches(':disabled'));
 if(!native&&await el.getAttribute('aria-disabled')!=='true')return {error:'not-disabled'};
 const {x,y,width,height}=box;
 await el.evaluate(e=>{
  window.testEvents.clear();
  window.testTarget=e;
  window.pressed=false;
  window.addEventListener('pointerdown',ev=>{window.pressed=ev.composedPath().includes(e)},{capture:true,once:true});
  const snapshot=()=>[e.checked,e.value,e.matches(':disabled'),e.getAttribute('aria-disabled'),
   document.querySelector('[data-chat-prompt]')?.value].join('|');
  const state=snapshot();
  window.held=()=>e.isConnected&&snapshot()===state;
 });
 p.signals.clear();
 await p.route('**/*',r=>{
  const req=r.request();
  if(new URL(req.url()).origin!==p.base)return r.abort();
  if(!['HEAD','GET'].includes(req.method())){
   p.signals.add('request');
   return r.fulfill({json:{ok:true}});
  }
  return r.fallback();
 });
 await el.evaluate(e=>e.focus());
 const focus=await el.evaluate(e=>document.activeElement===e);
 if(native===focus)return {error:'focus'};
 if(!native)await p.keyboard.press('Enter');
 const mobile=row.width===390;
 if(mobile)await p.touchscreen.tap(x+width/2,y+height/2);
 else await p.mouse.click(x+width/2,y+height/2);
 await p.waitForTimeout(350);
 const state=await f.evaluate(()=>({same:window.held(),hit:window.pressed,events:[...window.testEvents]}));
 if(!state.hit)return {error:'pointer-target'};
 const events=[...state.events,...p.signals];
 const forbidden=events.filter(event=>native||!['click','keydown'].includes(event));
 if(!state.same||forbidden.length)return {error:!state.same?'modified':'action',events};
 if(!native&&!events.includes('keydown'))return {error:'keyboard'};
 return {ok:true,action:mobile?'tap':'click',events:[native?'disabled':'aria-disabled']};
};
