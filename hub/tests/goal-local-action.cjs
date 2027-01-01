'use strict';
const a=require('node:assert/strict');
module.exports=async p=>{
  const bar=p.locator('[data-session-goal]:visible');
  const mark=bar.locator('[data-goal-action="complete"]');
  const undo=bar.locator('[data-goal-action="uncomplete"]');
  const ask=bar.locator('[data-goal-confirm]');
  const badge=bar.locator('[data-goal-local]');
  const focused=e=>e.evaluate(b=>b.matches(':focus-visible')&&getComputedStyle(b).outlineStyle!=='none');
  const themes=async label=>{
    let min=21;
    for(const theme of ['light','dark','black','matrix','neural']){
      await p.evaluate(t=>applyTheme(t,{remote:true}),theme);
      for(const phase of ['immediate','settled']){
        if(phase==='settled')await bar.evaluate(el=>Promise.all(el.getAnimations({subtree:true})
          .filter(anim=>Number.isFinite(anim.effect?.getComputedTiming().endTime))
          .map(anim=>anim.finished.catch(()=>{}))));
        const result=await bar.evaluate(require('./goal-contrast.cjs'));
        a.equal(result.overflow,0,theme+' '+phase);
        a.deepEqual(result.fail,[],theme+' '+phase);
        min=Math.min(min,result.min);
      }
    }
    console.log('PASS',label,p.viewportSize().width,'min contrast',min);
  };
  a.equal(await mark.isVisible(),true,'Missing independent Goal achievement action');
  if(p.viewportSize().width===390)a.ok(await mark.evaluate(el=>el.offsetWidth>=44&&el.offsetHeight>=44));
  await mark.press('Enter');
  await ask.waitFor();
  a.match(await ask.innerText(),/기기/);
  a.match(await ask.innerText(),/Codex/);
  a.ok(await focused(ask.getByRole('button',{name:'취소'})));
  await p.keyboard.press('Escape');
  a.ok(await focused(mark));
  a.ok(await badge.isHidden());
  await mark.press('Enter');
  await themes('goal confirmation');
  await p.keyboard.press('Tab');
  a.ok(await focused(ask.getByRole('button',{name:'달성 기록'})));
  await p.keyboard.press('Enter');
  await badge.waitFor();
  a.match(await badge.innerText(),/사용자.*달성.*기기/);
  a.equal(await bar.getAttribute('data-goal-status'),'active');
  a.ok(await focused(undo));
  await themes('user-confirmed Goal');
  if(p.viewportSize().width===390)await undo.tap();
  else await undo.press('Space');
  await mark.waitFor();
  a.ok(await badge.isHidden());
};
