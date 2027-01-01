'use strict';
const a=require('node:assert/strict');
module.exports=async(p,{active,standby},dir)=>{
  p.on('response',res=>{if(res.status()>=400) console.error('Failed fixture route',new URL(res.url()).pathname,res.status())});
  await p.route('**/api/projects/accounts?agent=agy',r=>r.fulfill({json:{
    accounts:[{id:active.id,label:'Current login'}]
  }}));
  await p.evaluate(([home,cwd])=>{
    state.features.terminalKinds={...state.features.terminalKinds,agy:true};
    state.agySwapAccounts=[home];
    openNewTermDrawer(cwd,null,'agy');
  },[active,dir]);
  const select=p.locator('#nAccount');
  await select.waitFor({state:'attached'});
  await p.waitForFunction(()=>[...document.querySelector('#nAccount').options].some(o=>o.value.startsWith('agyswap:')));
  await select.selectOption(active.id);
  const rows=await p.evaluate(profiles=>{
    state.agySwapAccounts=profiles;
    document.dispatchEvent(new Event('agy-quota'));
    document.dispatchEvent(new Event('agy-quota'));
    return [...document.querySelector('#nAccount').options].map(o=>[o.text,o.disabled,o.selected]);
  },[active,standby]);
  a.equal(rows.length,3);
  a.match(rows[1][0],/Nova.*Google AI Pro/);
  a.deepEqual(rows[1].slice(1),[false,true]);
  a.match(rows[2][0],/Orbit.*Google AI Plus/);
  a.deepEqual(rows[2].slice(1),[true,false]);
  a.equal(await select.inputValue(),active.id);
  a.ok(await select.evaluate(n=>n.getBoundingClientRect().right<=innerWidth+1));
  await p.keyboard.press('Escape');
  await select.waitFor({state:'detached'});
};
