'use strict';
const a=require('node:assert/strict');
module.exports=async(p,{active,standby},dir)=>{
  p.on('response',res=>{if(res.status()>=400) console.error('Failed fixture route',new URL(res.url()).pathname,res.status())});
  await p.route('**/api/projects/accounts?agent=agy',r=>r.fulfill({json:{
    accounts:[{id:active.id,label:'Current login',active:true,googleLogin:true}]
  }}));
  await p.evaluate(([home,cwd])=>{
    state.features.terminalKinds={...state.features.terminalKinds,agy:true};
    state.agySwapAccounts=[home];
    openNewTermDrawer(cwd,null,'agy');
  },[active,dir]);
  const select=p.locator('#nAccount');
  await select.waitFor({state:'attached'});
  await p.waitForFunction(id=>[...document.querySelector('#nAccount').options].some(o=>o.value===id),active.id);
  const current=await select.evaluate(el=>el.selectedOptions[0].text);
  a.ok(current.includes(active.name)&&current.includes(active.plan));
  a.equal(await p.locator('#nManageAcc').isVisible(),!active.remote);
  a.equal(await select.evaluate((el,name)=>[...el.options].filter(o=>!o.hidden&&o.text.includes(name)).length,active.name),1);
  const tile=p.locator('.nt-tile:has(input[value=agy])');
  a.match(await tile.innerText(),/Antigravity · Gemini[\s\S]*1/);
  await select.selectOption(active.id);
  const rows=await p.evaluate(profiles=>{
    state.agySwapAccounts=profiles;
    document.dispatchEvent(new Event('agy-quota'));
    document.dispatchEvent(new Event('agy-quota'));
    return [...document.querySelector('#nAccount').options].map(o=>[o.text,o.disabled,o.selected]);
  },[active,standby]);
  a.equal(rows.length,3);
  a.match(await tile.innerText(),/Google CLI.*2/);
  a.ok(rows[1][0].includes(active.name)&&rows[1][0].includes(active.plan));
  a.deepEqual(rows[1].slice(1),[false,true]);
  a.ok(rows[2][0].includes(standby.name)&&rows[2][0].includes(standby.plan));
  a.deepEqual(rows[2].slice(1),[true,false]);
  a.equal(await select.inputValue(),active.id);
  a.ok(await select.evaluate(n=>n.getBoundingClientRect().right<=innerWidth+1));
  await p.keyboard.press('Escape');
  await select.waitFor({state:'detached'});
};
