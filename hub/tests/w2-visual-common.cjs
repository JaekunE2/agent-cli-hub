'use strict';
const a=require('node:assert/strict');
const visible='.more-menu:visible';
async function fit(node){
  await node.waitFor();
  const dims=await node.evaluate(async el=>{
    const transitions=[];
    for(let n=el;n;n=n.parentElement)for(const anim of n.getAnimations()){
      if(anim.effect?.getTiming().iterations!==Infinity)transitions.push(anim.finished.catch(()=>{}));
    }
    await Promise.all(transitions);
    const b=el.getBoundingClientRect();
    return [b.left,b.top,b.right-innerWidth,b.bottom-innerHeight,el.scrollWidth-el.clientWidth,document.body.scrollWidth-innerWidth];
  });
  const [l,t,...delta]=dims;
  a.ok(l>=-1&&t>=-1&&delta.every(n=>n<=1),node+' '+dims.join(', '));
}
async function checkMenu(p){
  const menu=p.locator(visible);
  await fit(menu);
  a.doesNotMatch(await menu.innerText(),/멀티\s*세션\s*관제|채팅\s*미니맵/);
  const lines=await menu.locator('.mm-item').evaluateAll(items=>items.map(item=>{
    const label=item.querySelector('span:not(.ico)');
    const r=document.createRange();
    r.selectNodeContents(label);
    return [getComputedStyle(item).whiteSpace,new Set([...r.getClientRects()].map(b=>Math.round(b.top))).size];
  }));
  a.ok(lines.length>0);
  for(const row of lines)a.deepEqual(row,['nowrap',1]);
  return menu;
}
async function escape(p){
  await p.keyboard.press('Escape');
  await p.locator(visible).waitFor({state:'hidden'});
}
async function share(p,selector){
  await p.locator(selector).press('Enter');
  const menu=await checkMenu(p);
  const button=menu.locator('.mm-item').filter({hasText:'현재 세션 공유'});
  a.equal(await button.count(),1);
  a.doesNotMatch(await menu.innerText(),/계정\s*·?\s*CLI\s*전환/);
  await button.press('Enter');
  const panel=p.locator('[data-sh-root]');
  await fit(panel);
  a.ok(await panel.locator('[data-sh-mask]').isChecked());
  await p.keyboard.press('Escape');
  await panel.waitFor({state:'hidden'});
}
async function smart(p,en=false){
  const toggle=p.locator('.smart-switch[data-ready]:visible');
  await fit(toggle);
  a.equal((await toggle.innerText()).trim(),en?'Progress':'진행 보고');
  a.equal(await toggle.getAttribute('role'),'switch');
  a.match(await toggle.getAttribute('aria-label'),en?/Progress/:/진행 보고/);
  const w=await toggle.evaluate(el=>el.offsetWidth);
  for(const enabled of [true,false]){
    await toggle.press('Space');
    await p.locator('.smart-switch[aria-checked="'+enabled+'"]:visible').waitFor();
    const tip=await toggle.getAttribute('title');
    a.equal(await toggle.getAttribute('aria-description'),tip);
    a.match(tip,enabled?(en?/turn off/i:/끄기/):(en?/extra tokens/i:/추가 토큰/));
    a.equal(await toggle.evaluate(el=>el.offsetWidth),w);
  }
}
module.exports={fit,checkMenu,escape,share,smart};
