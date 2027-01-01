'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

async function check(browser, url, width) {
  const p = await browser.newPage({viewport:{width,height:844},hasTouch:width===390,serviceWorkers:'block'});
  p.setDefaultTimeout(6000);
  const errors = [], switches = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
  const term = {id:'2',sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000002',agent:'codex',startedAt:123,
    account:{id:'demo'},cwd:'D:/demo',exited:null,status:'idle',model:'one',effort:'high'};
  const other = {...term,id:'1',sessionId:term.sessionId.slice(0,-1)+'1',model:'other',effort:'low'};
  const record = {agent:'codex',sessionId:term.sessionId.slice(0,-1)+'3',model:'two',firstPrompt:'past'};
  const models = ['one','two','other'].map(id => ({id,label:id,efforts:['low','high','persistent']}));
  await p.route('**/*', r => {
    const req = r.request(), u = new URL(req.url());
    if (u.origin !== url) return r.abort();
    const send = json => r.fulfill({json});
    switch (u.pathname) {
      case '/api/overview': return send({terms:[other,term],live:[],consoles:[]});
      case '/api/recent': return send({sessions:[record]});
      case '/api/projects/cli-options': return send({options:{codex:{models}}});
      case '/api/switch/candidates': return send({candidates:[{agent:'codex',id:'demo',label:'Demo',current:true}]});
      case '/api/switch':
        switches.push(req.postDataJSON());
        if (switches.length===1) return send({ok:false,error:'Synthetic refusal'});
        Object.assign(other,{id:'8',startedAt:456,model:'two',effort:'persistent'});
        return send({ok:true,term:other});
      case '/api/term/new': case '/api/term/send': errors.push(u.pathname); return send({});
      default: return r.continue();
    }
  });
  const open = async () => {
    const gear = p.locator('[data-chat-settings]');
    if (width === 390 && !(await gear.isVisible())) {
      await p.tap('[data-chat-tools]');
      await p.getByRole('menuitem',{name:'실행 설정'}).tap();
    } else await gear.press('Enter');
    await p.waitForFunction(() => document.querySelector('[data-chat-acc]')?.value==='demo');
  };
  const values = async (model, effort, current=model) => {
    await p.waitForFunction(([m,e,c]) =>
      document.querySelector('[data-chat-model-pick]')?.value===m &&
      document.querySelector('[data-chat-effort]')?.value===e &&
      document.querySelector('[data-chat-saved]')?.textContent.includes(c),[model,effort,current]);
  };
  const refresh = () => p.evaluate(() => refreshOverview());
  await p.goto(url+'/?open=t:2&tab=chat');
  await p.locator('[data-chat-prompt]:visible').waitFor();
  await open();
  await values('one','high','현재 · one · high');
  Object.assign(term,{model:'two',effort:'persistent',serviceTier:'fast'});
  await refresh();
  await values('two','persistent','현재 · two · persistent');
  assert.ok(await p.isChecked('[data-chat-fast]'));
  const apply = p.locator('[data-chat-apply]');
  assert.ok(await apply.isHidden());
  await p.selectOption('[data-chat-effort]','low');
  Object.assign(term,{model:'one',effort:'high',serviceTier:'default'});
  await refresh();
  await values('two','low','현재 · one · high');
  await apply.click();
  await p.getByText('Synthetic refusal',{exact:true}).waitFor();
  assert.deepEqual(switches.map(s => [s.termId,s.sessionId,s.model,s.effort]),[['2',term.sessionId,'two','low']]);
  await values('two','low','현재 · one · high');
  await apply.press('Escape');
  await p.locator('[data-chat-me]').waitFor({state:'hidden'});
  await values('one','high');
  assert.ok(!await p.isChecked('[data-chat-fast]'));
  await open();
  Object.assign(term,{model:'two',effort:undefined});
  await refresh();
  await values('two','','현재 · two');
  assert.ok(await apply.isHidden());
  term.effort='xhigh'; // The active CLI can be newer than the cached option list.
  await refresh();
  await values('two','xhigh','현재 · two · xhigh');
  assert.ok(await p.isDisabled('[data-chat-effort] option:checked'));
  assert.ok(await apply.isHidden());
  await p.evaluate(() => select({kind:'term',id:'1'},'chat'));
  await open();
  await values('other','low','현재 · other · low');
  await p.selectOption('[data-chat-model-pick]','one');
  await p.selectOption('[data-chat-effort]','high');
  await apply.click();
  await p.waitForFunction(() => String(state.sel.id)==='8');
  await p.getByText(/two · persistent 설정으로 세션을 연결했습니다/).waitFor();
  assert.deepEqual(switches.map(s => [s.termId,s.model,s.effort]),[['2','two','low'],['1','one','high']]);
  await p.evaluate(() => select({kind:'term',id:'8'},'chat'));
  await open();
  await values('two','persistent','현재 · two · persistent');
  await p.evaluate(r => {
    chatLaunchPrefs.set(r.sessionId,{agent:r.agent,account:'demo',model:'one',effort:'low'});
    return select({kind:'recent',id:r.sessionId,archivedRecord:r},'chat');
  },record);
  await open();
  await values('two','','최근 실행 · two');
  assert.doesNotMatch(await p.textContent('[data-chat-saved]'),/one|low/);
  await p.reload();
  await p.locator('[data-chat-prompt]:visible').waitFor();
  await open();
  await values('two','','최근 실행 · two');
  assert.deepEqual(errors,[]);
  await p.close();
  console.log('PASS session model, edit, refusal, cancel, switch, navigation and history reload',width);
}

(async () => {
  const app = await fixture({list:()=>[],hidden:()=>new Set()});
  const browser = await chromium.launch({args:['--disable-gpu']});
  try { for (const width of [1280,390]) await check(browser,app.url,width); }
  finally { await browser.close(); await app.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
