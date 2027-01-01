'use strict';
const a=require('node:assert/strict');
const phase=require('./phase-fixture.cjs'),daily=require('./provider/project-today.cjs');
const accounts=['Codex','Claude'].map(provider=>({id:'shared',label:provider+' QA',provider,ok:true,
  meters:[{name:'5h',usedPercent:93},{name:'Weekly',usedPercent:32}]}));
const candidates=[{id:'shared',agent:'codex',label:'Codex QA',current:true,default:true,fiveH:93,weekly:32}];
async function setup(page){
  await page.route('**/api/switch/candidates',r=>r.fulfill({json:{candidates}}));
  await page.route(/\/api\/usage(?:\?|$)/,r=>r.fulfill({json:{available:true,accounts,generatedAt:Date.now()}}));
  await page.route('**/api/codex/**',r=>r.fulfill({json:{groups:[],available:false}}));
}
async function check({open,server,data}){
  const {id}=data,lang=process.env.ACH_LANG;
  for(const width of [1280,390]){
    const p=await open(width,setup);
    a.equal(await p.locator('html').getAttribute('lang'),lang);
    await p.waitForFunction(id=>!!recentSession(id),id);
    await p.evaluate(id=>select({kind:'recent',id},'chat'),id);
    await p.locator('#view [data-chat-prompt]:visible').first().waitFor();
    const button=p.locator('#bar [data-session-tokens]:not([hidden])');
    await button.waitFor({state:'attached'});
    const en=lang==='en';
    a.match(await button.textContent(),en?/260.*Today 110/i:/260.*오늘 110/);
    if(width===390){
      await p.locator('#btnRecMore').click();
      await p.locator('.more-menu').getByText(en?/Total tokens.*Today 110/i:/누적 토큰.*오늘 110/).click();
    }else await button.press('Enter');
    await p.locator('.drw-kv:visible').first().waitFor();
    const rows=await p.locator('.drw-kv:visible').allTextContents();
    const expected=en?['Total tokens260','Total today110','Cache reads today15','Input cache hit rate21%']:
      ['전체 토큰260','오늘 전체110','오늘 캐시 읽기15','입력 캐시 적중률21%'];
    a.ok(expected.every(v=>rows.includes(v)),rows.join('|'));
    if(en)a.doesNotMatch(rows.join('|'),/[가-힣]/);
    await p.keyboard.press('Escape');
    await p.locator('.drw-kv:visible').first().waitFor({state:'hidden'});
    const chip=p.locator('[data-ux-quota-chip]').filter({hasText:en?'5h 7% · Weekly 68% left':'5시간 7% · 주간 68% 남음'});
    await chip.waitFor();
    a.ok(await chip.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth&&document.documentElement.scrollWidth<=innerWidth));
    await chip.click();
    await p.waitForFunction(()=>state.sel.kind==='usage'&&state.usageFilter==='codex');
    await require('./usage-existing-inbox.cjs')(p,width);
    await require('./provider/project-today-ui.cjs')(p,width,lang);
  }
  await daily.increment(server,data);
}
(async()=>{
  const langs=['ko','en'].includes(process.env.ACH_LANG)?[process.env.ACH_LANG]:['ko','en'];
  for(const lang of langs){
    process.env.ACH_LANG=lang;
    await phase(daily.seed,check);
  }
})().catch(e=>{console.error(e.stack.split('?')[0]);process.exitCode=1});
