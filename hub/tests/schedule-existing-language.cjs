'use strict';
const a=require('node:assert/strict');
module.exports=async(p,en)=>{
  if(en){
    const unresolved=await p.locator('.sch-editor').evaluate(el=>{
      const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      const rows=new Set();
      while(walker.nextNode()){
        const text=walker.currentNode.textContent.trim();
        if(/[가-힣]/.test(text))rows.add(text.slice(0,110));
      }
      return [...rows];
    });
    a.deepEqual(unresolved,[],'English schedule editor');
  }
  for(const [selector,english,korean] of [
    ['[data-sch-review] legend',/Review previous settings/,/이전 설정 확인/],
    ['[data-sch-review] label',/Remove these settings/,/위 설정을 제거/],
    ['[data-sch-active-hint]',/Pause this older schedule/,/이전 예약입니다/],
    ['[data-sch-pause-now]',/Pause now/,/지금 일시정지/],
    ['[data-event-help]',/error detection is unavailable/,/오류 감지를 지원하지/],
    ['[name=overlap] option:checked',/unavailable/i,/지원 안 함/],
    ['[name=eventType] option:checked',/unavailable/i,/지원 안 함/],
    ['fieldset:disabled legend',/Unavailable/i,/지원 안 함/]
  ]){
    a.match(await p.locator('.sch-editor '+selector).textContent(),en?english:korean,selector);
  }
};
