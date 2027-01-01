'use strict';
// Executed inside the isolated document. Keep raw user-facing values in the frame.
module.exports=e=>{
  window.testTarget=e;
  const events=window.testEvents;
  events.clear();
  e.addEventListener('focus',()=>events.add('focus'),true);
  const snapshot=()=>[e.getAttribute('aria-pressed'),e.getAttribute('aria-expanded'),e.getAttribute('aria-selected'),
   e.getAttribute('aria-checked'),e.checked,e.value,e.closest('details')?.open].join('|');
  const selected=()=>e.matches('.on,.active,.sel,[aria-current=page],[aria-current=true],[aria-selected=true],[aria-pressed=true],[aria-checked=true],:checked');
  const wasSelected=selected();
  const prevFocus=document.activeElement;
  const rich=document.querySelector('.wiki-rich[contenteditable]');
  const markup=rich?.innerHTML;
  let scroll;
  window.addEventListener('click',()=>{
   scroll=[];
   for(let x=e.parentElement;x;x=x.parentElement)scroll.push([x,x.scrollTop,x.scrollLeft]);
  },{capture:true,once:true});
  window.afterState=()=>{
   const out=[...events];
   if(!e.isConnected)out.push('replaced');
   if(snapshot()!==prev||e.isConnected&&wasSelected!==selected())out.push('changed');
   if(e.isConnected&&wasSelected&&selected())out.push('selected-kept');
   if(e.matches('h2[tabindex]')&&document.activeElement===e)out.push('header-focus');
   if(e.options&&!choice&&e.isConnected&&snapshot()===prev)out.push('no-choice');
   if(before!==document.body.innerText)out.push('content');
   if(rich?.isConnected&&markup!==rich.innerHTML)out.push('formatted');
   const active=document.activeElement;
   if(active&&active!==prevFocus&&active!==document.body&&!e.contains(active))out.push('focus-moved');
   if(scroll?.some(([x,t,l])=>x.isConnected&&(t!==x.scrollTop||l!==x.scrollLeft)))out.push('scrolled');
   return out;
  };
  const prev=snapshot(),before=document.body.innerText;
  const choice=e.options&&Array.from(e.options).find(o=>!o.disabled&&!o.selected);
  return {tag:e.localName,type:e.type,editing:e.isContentEditable,readonly:e.readOnly,
   choice:choice?.index,min:e.min,max:e.max,current:e.value==='3'};
 };
