'use strict';
const a=require('node:assert/strict');
module.exports=async({p,act,enter})=>{
  const closeAlerts=()=>p.locator('.toast-close').evaluateAll(xs=>xs.forEach(x=>x.click()));
  let choices=0;
  for(const [key,fields] of [
    ['Theme',['hubVfx','motionMode','hubFont','hubStyle','hubTheme']],
    ['TopRightApp',['hubTopRightApp','terminalShortcutShell','sideStaleDays','dormantHours','dailyTokenBudget']],
    ['Notifications',['hubAlertCue']]
  ]){
    await enter(key);
    for(const id of fields){
      const s='#'+id;
      if(id==='hubTopRightApp')await p.locator(s+' [value=sample]').waitFor({state:'attached'});
      const start=await p.inputValue(s);
      const rest=await p.locator(s).evaluate(e=>[...e.options].filter(o=>!o.disabled&&!o.hidden&&o.value!==e.value).map(o=>o.value));
      a.ok(rest.length,s);
      for(const value of [...rest,start]){
        await p.selectOption(s,value);
        await p.waitForFunction(()=>!uiPrefsWriting);
        a.equal(await p.inputValue(s),value,s);
        ++choices;
        if(value===start||value===rest.at(-1)){
          await enter(key);
          a.equal(await p.inputValue(s),value,s+' reopen');
        }
      }
      await closeAlerts();
    }
  }
  const notify='[data-notify-device]';
  const checked=()=>p.getAttribute(notify,'aria-pressed');
  if(await checked()==='true')await act(notify);
  await act(notify);
  a.equal(await checked(),'false');
  await p.evaluate(()=>Notification.permission='granted');
  for(const v of ['true','false']){
    await act(notify);
    await enter('Notifications');
    a.equal(await checked(),v);
  }
  await closeAlerts();
  await enter('Theme');
  for(const s of ['#hubNavMove','#hubNavEffect']){
    const was=await p.getAttribute(s,'aria-checked');
    for(const value of [String(was!=='true'),was]){
      await act(s);
      await p.waitForFunction(()=>!uiPrefsWriting);
      await enter('Theme');
      a.equal(await p.getAttribute(s,'aria-checked'),value,s);
    }
  }
  console.log('Selections',choices);
};