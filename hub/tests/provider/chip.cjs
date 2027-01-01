'use strict';
const a=require('node:assert/strict');
module.exports=async(page,value,width)=>{
  const candidates=[{agent:'codex',id:'other',current:true,fiveH:98,weekly:99},
    {agent:'codex',id:'fixture',fiveH:10,weekly:40},{agent:'codex',id:'busy',fiveH:85,weekly:10}];
  await page.route('**/api/switch/candidates',r=>r.fulfill({json:{candidates}}));
  await page.evaluate(async value=>{
    await window.HUB_DIRECT_CLI.getCandidates(true);
    setBar('<button type="button" data-session-tokens hidden><b></b> 토큰</button>');
    paintSessionTokens(value);
    const dialog=projectDialog('실행 설정','<div data-chip-host class="chat-conn-bar"></div>',()=>{});
    dialog.querySelector('[data-chip-host]').append(document.querySelector('#bar [data-session-tokens]').cloneNode(true));
  },value);
  const tokens=page.locator('[data-chip-host] [data-session-tokens]');
  a.match(await tokens.innerText(),/260.*오늘 110/);
  a.match(await tokens.getAttribute('aria-label'),/오늘 캐시 읽기 15/);
  await tokens.evaluate(el=>el.remove());
  const chip=page.locator('[data-ux-quota-chip]');
  for(const [account,text,warn] of [['fixture','5시간 90% · 주간 60% 남음',false],
    ['busy','⚠ 5시간 15% · 주간 90% 남음',true],['offline','한도 미확인',false]]){
    await page.evaluate(account=>window.HUB_UX.syncQuotaChip(document.querySelector('[data-chip-host]'),
      {agent:'codex',accountId:account}),account);
    await chip.filter({hasText:text}).waitFor();
    a.equal(await chip.count(),1);
    a.equal(await chip.evaluate(el=>el.classList.contains('warn')),warn);
    a.ok(await chip.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&getComputedStyle(el).whiteSpace==='nowrap'));
  }
  await page.keyboard.press('Escape');
  await page.locator('dialog.pj-dialog[open]').waitFor({state:'hidden'});
  console.log('PASS today tokens and 10%/85%/offline account chip',width);
};
