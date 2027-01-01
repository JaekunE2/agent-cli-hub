'use strict';
const a=require('node:assert/strict');
module.exports=async({q,hit})=>{
  await hit('#flowExecute');
  await q('#missionState:has-text("일반 Codex 세션")').waitFor();
  await q('#missionGoal').fill('합성 목표');
  await q('#missionScope').fill('테스트 범위');
  await hit('#missionRefresh');
  await hit('#missionWatch');
  a.ok(await q('#missionStart').isDisabled());
  a.ok(await q('#missionOpen').isDisabled());
  await hit('#missionAccess');
  a.ok(await q('#flowMode').evaluate(e=>e===document.activeElement));
  a.ok(await q('#flowAccess').evaluate(e=>e.open));
  async function key(from,stroke,to){
    await q('#'+from).press(stroke);
    a.ok(await q('#'+to).evaluate(t=>t.matches(':focus-visible')&&t.tabIndex===0&&
      t.getAttribute('aria-selected')==='true'&&!document.getElementById(t.getAttribute('aria-controls')).hidden),to);
  }
  await key('integratedTab','ArrowRight','configTab');
  await key('configTab','Home','dotTab');
  await key('dotTab','ArrowRight','museTab');
  await key('museTab','ArrowRight','pickleTab');
  await q('#pkStatus:has-text("새 작업")').waitFor();
  await key('pickleTab','End','configTab');
  await q('#configTab').press('Tab');
  a.ok(await q('#prefCommon').evaluate(t=>t.matches(':focus-visible')));
  await key('prefCommon','ArrowRight','prefDot');
  await q('#relaySummary:has-text("최대 3왕복")').waitFor();
  await hit('#dots');
  await hit('#gatewayShortcut');
  a.ok(await q('#applyRow').isHidden());
  a.ok(await q('#pkPermissions').isDisabled());
  await key('prefPickle','ArrowLeft','prefMuse');
  await hit('#muse');
  a.ok(await q('#account').isDisabled());
  await hit('#muse');
  await q('#account').selectOption('3');
  await key('prefMuse','Home','prefCommon');
  await key('prefCommon','End','prefPickle');
  await key('prefPickle','ArrowRight','prefCommon');
  await q('#pairHelp').press('Space');
  a.ok(await q('#pairNote').isVisible());
  await hit('#pairHelp');
  a.equal(await q('#pairHelp').getAttribute('aria-expanded'),'false');
};
