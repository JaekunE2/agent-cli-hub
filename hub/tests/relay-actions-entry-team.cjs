'use strict';
const a=require('node:assert/strict');
module.exports=async({page,q,pane,hit,child,calls,reload})=>{
  const frame=child('통합 AI 사용'),el=s=>frame.locator(s);
  await el('#flowAlert:has-text("합성 연결 실패")').waitFor();
  a.equal(await el('iframe').count(),0);
  a.ok(await el('nav').isHidden());
  await hit(el('#flowRefresh'));
  await el('[name=continuous]:enabled').waitFor({state:'attached'});
  a.equal(await el('#flowAlert').textContent(),'');
  a.equal(await el('#flowTalk').getAttribute('aria-pressed'),'true');
  await hit(el('#flowWrite'));
  await el('[name=goal]').fill('합성 초안');
  await hit(el('#flowExecute'));
  await el('#missionState:has-text("일반 Codex 세션")').waitFor();
  a.ok(await el('#missionStart').isDisabled());
  await hit(el('#flowTalk'));
  a.equal(await el('[name=goal]').inputValue(),'합성 초안');
  await el('#flowAccess summary').press('Enter');
  await el('#flowMode').selectOption('confirm');
  await hit(el('#flowApply'));
  await el('#flowSaved:has-text("저장했습니다")').waitFor();
  await hit(el('#flowCustom summary'));
  await hit(el('#flowQuick [data-people="Dots,Muse"]'));
  await hit(el('#flowForm .primary'));
  await el('#flowAlert:has-text("합성 토의 거절")').waitFor();
  a.equal(await el('[name=goal]').inputValue(),'합성 초안');
  await el('details:has(>#assistantTabs)>summary').press('Enter');
  for(const name of ['bird','duet','grok']){
    a.ok(await pane(name).isHidden());
    await hit(el('#'+name+'Toggle'));
    await pane(name).waitFor();
  }
  for(const theme of ['light','dark','black','neural','matrix']){
    await page.evaluate(t=>{applyTheme(t);applyStyle('sakuga')},theme);
    a.ok(await el('#assistantTabs').evaluate((e,t)=>{
      const host=parent.document.documentElement,doc=document.documentElement;
      return host.dataset.theme===t&&getComputedStyle(doc).getPropertyValue('--bg')===
        getComputedStyle(host).getPropertyValue('--bg')&&
        [e,doc,document.querySelector('#flowMembers')].every(n=>n.clientWidth&&n.scrollWidth<=n.clientWidth+1);
    },theme),theme);
  }
  a.ok(await q('#dotsFloat .df-hd').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  a.equal(calls.filter(c=>c.action==='integrated'&&!c.value.op).length,2);
  a.equal(calls.filter(c=>c.value.op==='start').length,1);
  await reload(frame,4);
};
