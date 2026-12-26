'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');

(async () => {
  const {app} = await require('./chat-session-fixture')();
  const b = await chromium.launch({args:['--disable-gpu']});
  try {
    const ctx = await b.newContext();
    const sent = [], errors = [];
    const term = {id:'2', startedAt:12345, status:'idle', exited:null, sessionId:'shared', agent:'codex'};
    await ctx.route('**/api/overview*', r=>r.fulfill({json:{terms:[term]}}));
    await ctx.route('**/api/term/send', r=>{
      sent.push(r.request().postDataJSON().text);
      return r.fulfill({json:{ok:true}});
    });
    const open = async () => {
      const p = await ctx.newPage();
      p.on('pageerror',e=>errors.push(e.message));
      p.setDefaultTimeout(6000);
      await p.goto(app.url+'/?open=t:2&tab=chat');
      const input = p.locator('[data-chat-prompt]:visible').first();
      await input.waitFor();
      return {p,input};
    };
    const a = await open();
    await a.input.fill('first tab');
    await a.p.waitForFunction(()=>HUB_UX.drafts.get('shared')==='first tab');
    const second = await open();
    await second.input.fill('second draft');
    await second.p.waitForFunction(()=>HUB_UX.drafts.get('shared')==='second draft');
    await a.input.press('Enter');
    await a.p.waitForFunction(()=>promptHistoryList('shared').includes('first tab'));
    const read = () => a.p.evaluate(()=>[JSON.parse(localStorage.getItem('ccd.draft.shared')),HUB_UX.drafts.get('shared')]);
    assert.deepEqual(await read(), ['second draft','second draft']);
    await second.p.reload();
    await second.input.waitFor();
    assert.equal(await second.input.inputValue(),'second draft');
    assert.deepEqual(await read(), ['second draft','second draft']);
    assert.deepEqual(sent,['first tab']);
    assert.deepEqual(errors,[]);
    console.log('PASS submitting an older tab preserves the newer draft and its sidebar indicator');
  } finally { await b.close(); await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
