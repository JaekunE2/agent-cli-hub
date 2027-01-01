'use strict';
const a=require('node:assert/strict');
module.exports=async(p,mobile)=>{
  const key=k=>p.keyboard.press(k),l=s=>p.locator(s).first();
  const row=l('.side-history .srow');
  const fit=await p.evaluate(()=>{
    const {terms,unreadTerms}=state,now=Date.now();
    state.terms=Array.from({length:48},(_,i)=>({id:'qa-'+i,agent:'codex',title:'QA',exited:null,
      startedAt:now-5000,lastInputAt:now-3000,turnEndedAt:i%4===2?now-1000:0,
      status:i%4===3?'busy':'idle',responseKind:i%4===1?'approval':''}));
    state.unreadTerms=new Set(state.terms.filter(t=>t.turnEndedAt).map(t=>t.id));
    renderSide();
    const nodes=document.querySelectorAll('#side,.side-status-chips,.side-status-chip,.session-filters');
    const result=nodes.length===8&&[...nodes].every(e=>e.scrollWidth<=e.clientWidth+1);
    Object.assign(state,{terms,unreadTerms});renderSide();
    return result;
  });
  a.ok(fit,'session counters fit');
  const theme=await p.getAttribute('html','data-theme');
  await l('#btnTheme').click();
  a.notEqual(await p.getAttribute('html','data-theme'),theme);
  const apps=l('[data-see-apps]');
  if(await apps.isVisible()){
    const items=p.locator('[data-side-app-chip]'),n=await items.count();
    await apps.click();a.ok(await items.count()>n);
    await apps.click();a.equal(await items.count(),n);
  }
  await p.fill('#sideFilter','qanonmatch');
  await row.waitFor({state:'hidden'});
  await p.fill('#sideFilter','');
  await row.waitFor();
  const agent=l('#side [data-session-agent]');
  for(const v of ['claude','codex','']){
    await agent.selectOption(v);
    await row.waitFor({state:v==='claude'?'hidden':'visible'});
    a.equal(await agent.inputValue(),v);
  }
  for(const f of ['live','']){
    await l('[data-rfilt="'+f+'"]').click();
    await l('[data-rfilt="'+f+'"][aria-pressed=true]').waitFor();
  }
  for(const f of ['busy','attention','waiting','done','']){
    const chip=l('[data-sfilt="'+f+'"]');
    await (mobile?chip.tap():chip.press('Enter'));
    a.equal(await chip.getAttribute('aria-pressed'),'true');
  }
  await row.waitFor();
  if(mobile){
    await row.locator('[data-side-actions]').tap();
    await l('.more-menu').waitFor();
    await key('Escape');
    if(await p.evaluate(()=>document.body.classList.contains('drawer')))await p.click('#backdrop',{position:{x:380,y:200}});
  }
  for(const chord of ['Control+k','Control+p']){
    await key(chord);
    await l('#cmdkIn').waitFor();
    await key('ArrowDown');await key('Escape');
    await l('#cmdkIn').waitFor({state:'hidden'});
  }
  await key('Alt+Shift+i');
  await l('#hubEventInboxHost').waitFor();
  for(const f of ['reply','error','quota','all']){
    const tab=l('[data-ib-f='+f+']');
    await tab.click();a.equal(await tab.getAttribute('aria-selected'),'true');
  }
  await key('Escape');
  await l('#hubEventInboxHost').waitFor({state:'hidden'});
};
