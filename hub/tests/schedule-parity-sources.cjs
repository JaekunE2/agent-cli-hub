'use strict';
const a=require('node:assert/strict');
module.exports=async(page,field)=>{
  const values=await field('eventType').evaluate(el=>{
    const prior=state.terms,history=state.recent;
    const live=['claude','agy','codex'].map(agent=>({id:agent,sessionId:'live-'+agent,title:agent,agent,exited:null}));
    const extra=['operator','remoteRun','hibernation','exited'].map(flag=>({...live[0],sessionId:flag,[flag]:true}));
    const duplicate={...live[1],sessionId:'same'};
    try{
      state.terms=[...live,...extra,duplicate,{...duplicate,id:'another'}];
      state.recent=[{sessionId:'chat-demo',structured:true,agent:'local',title:'local'}];
      el.value='agent';
      el.dispatchEvent(new Event('change',{bubbles:true}));
      return Array.from(el.form.elements.eventSource.options,o=>o.value);
    }finally{
      state.terms=prior;
      state.recent=history;
    }
  });
  a.deepEqual(values.sort(),['','live-agy','live-claude','live-codex']);
  a.ok(await field('eventType').locator('[value=error]').isDisabled());
  a.equal(await page.locator('[name=fallbackAccountId]').inputValue(),'');
};
