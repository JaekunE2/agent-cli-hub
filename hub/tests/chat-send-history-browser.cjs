'use strict';
// Exercise a Claude session without depending on live terminals or delivering input.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
(async () => {
  const errors = [], sent = [];
  let fail = false;
  const term = {id:'3',agent:'claude',claude:true,status:'idle',cwd:'D:\\demo',exited:null,
    startedAt:100,sessionId:'aaaaaaaa-bbbb-cccc-dddd-000000000003'};
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()},async (url,req,res)=>{
    if(url.pathname==='/api/overview'){
      res.end(JSON.stringify({terms:[term],consoles:[],live:[],consolesOff:true}));
      return true;
    }
    if(req.method!=='POST') return false;
    if(url.pathname!=='/api/term/send'){
      res.writeHead(409).end(JSON.stringify({ok:false,error:'unexpected fixture mutation'}));
      return true;
    }
    let body='';
    for await(const chunk of req)body+=chunk;
    sent.push(JSON.parse(body));
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify(fail ? { ok:false,error:'fixture rejected',delivery:'not-sent' } : {ok:true}));
    return true;
  });
  let browser;
  try {
    browser=await chromium.launch();
    const page=await browser.newPage();
    page.setDefaultTimeout(7000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(app.url);
    await page.waitForFunction(() => booted && state.terms?.length);
    await page.evaluate(() => {
      const term = state.terms.find(t => t.claude && t.exited === null && t.sessionId);
      select({ kind: 'term', id: term.id }, 'chat');
    });
    const input = page.locator('.chat-comp-host textarea');
    const send = page.locator('.chat-comp-host .chat-reply-in button.primary');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.evaluate(() => { hubVfx.setLevel('vivid'); hubMotion.setMotion('standard'); });
    await input.evaluate(el => {
      el.value='파도 🌊👋🏻';
      ChatFeed.clearSent(el);
      const wave=document.querySelector('.chat-send-wave');
      if (!wave.querySelector('svg path') || !wave.querySelector('svg').getAnimations().length)
        throw Error('Missing animated wave');
      window.waveLetters=Array.from(wave.querySelectorAll('span'), span=>span.textContent);
    });
    assert.deepEqual(await page.evaluate(()=>window.waveLetters), ['파','도','🌊','👋🏻']);
    await input.fill('fixture successful prompt');
    await send.click();
    await page.waitForFunction(() => document.querySelector('.chat-comp-host textarea')?.value === '');
    await input.press('ArrowUp');
    assert.equal(await input.inputValue(), 'fixture successful prompt');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.locator('.chat-send-wave').waitFor({state:'detached'});
    await input.evaluate(el=>ChatFeed.clearSent(el));
    assert.equal(await page.locator('.chat-send-wave').count(),0);
    fail = true;
    await input.fill('fixture failed draft');
    await send.click();
    await page.locator('[data-chat-send-note]').getByText(/fixture rejected/).waitFor();
    assert.equal(await input.inputValue(), 'fixture failed draft');
    assert.equal(sent.length, 2);
    assert.deepEqual(errors, []);
    console.log('PASS merged composer: successful send enters history, rejected send preserves draft, no page errors');
  } finally { await browser?.close(); await app.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
