'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

(async () => {
  let reject = true, disconnect = false;
  const writes = [], errors = [], receipts=[], stream=[];
  const received=new Set();
  const app = await fixture({ list: () => [], hidden: () => new Set() }, async (url, req, res) => {
    if (!['/api/term/send','/api/term/delivery','/api/term/stream'].includes(url.pathname))return false;
    let text = '';
    req.setEncoding('utf8');
    for await (const part of req) text += part;
    const body=JSON.parse(text);
    if(url.pathname==='/api/term/stream'){
      if(body.data)stream.push(body);
      res.end(JSON.stringify({ok:true}));return true;
    }
    if(url.pathname==='/api/term/delivery'){
      receipts.push(body.deliveryId);
      res.end(JSON.stringify({ok:received.has(body.deliveryId),queued:true,queueId:'q'}));return true;
    }
    writes.push(body);
    if(body.text==='lost reply'){
      received.add(body.deliveryId);
      res.writeHead(502).end();return true;
    }
    if (disconnect) { disconnect = false; res.destroy(); return true; }
    await new Promise(resolve => setTimeout(resolve, 200));
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(reject ? { ok: false, error: '입력 거절', delivery: 'not-sent' } : { ok: true }));
    return true;
  });
  let browser;
  try {
    browser = await chromium.launch({args:['--disable-gpu']});
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(app.url + '/?t=fixture&open=t:2&tab=split');
    const chat = page.locator('[data-chat-prompt]:visible'), term = page.locator('#tin');
    await chat.fill('채팅 초안');
    if (!await term.isVisible()) await page.click('#tDockToggle');
    await term.fill('터미널 초안');
    await page.reload();
    await chat.waitFor();
    if (!await term.isVisible()) await page.click('#tDockToggle');
    assert.equal(await chat.inputValue(), '채팅 초안');
    assert.equal(await term.inputValue(), '터미널 초안');
    await term.press('Enter');
    await page.getByText('입력 거절', { exact: true }).first().waitFor();
    assert.equal(await term.inputValue(), '터미널 초안');
    reject = false;
    await term.evaluate(el => {
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
      el.dispatchEvent(new CompositionEvent('compositionend'));
    });
    await page.waitForSelector('#tsend:disabled');
    await page.waitForSelector('#tsend:enabled');
    assert.deepEqual(writes.map(x => x.text), ['터미널 초안', '터미널 초안']);
    assert.equal(await term.inputValue(), '');
    assert.equal(await chat.inputValue(), '채팅 초안');
    await page.evaluate(() => {
      state.features.deliveryReceipts = true;
      state.terms.find(t => String(t.id) === '2').startedAt = 12345;
    });
    disconnect = true;
    await chat.press('Enter');
    await page.waitForSelector('.chat-send-btn:disabled');
    await chat.fill('다음 초안');
    await page.waitForSelector('.chat-send-btn:enabled');
    assert.equal(writes.length, 4);
    assert.ok(writes[2].deliveryId);
    assert.deepEqual(writes[2], writes[3]);
    const receipt=await page.evaluate(async()=>{
      state.features.deliveryLookup=true;
      state.features.deliveryReceipts=true;
      return api('/api/term/send',{method:'POST',body:{id:'2',text:'lost reply',expectedStartedAt:12345,submit:true}});
    });
    assert.equal(receipt.queueId,'q');
    assert.equal(received.size,1);
    assert.deepEqual(receipts,[writes[4].deliveryId]);
    await page.reload();
    assert.equal(await chat.inputValue(), '다음 초안');
    await page.evaluate(()=>{
      state.terms.push({id:'3',kind:'powershell',startedAt:2468,exited:null,cwd:'D:/demo'});
      select({kind:'term',id:'3'},'screen');
    });
    if(!await term.isVisible())await page.click('#tDockToggle');
    await term.fill('echo hello');
    await page.click('#tsend');
    await page.waitForFunction(()=>document.querySelector('#tin')?.value==='');
    assert.equal(writes.length,5);
    assert.deepEqual(stream.map(b=>[b.id,b.expectedStartedAt,b.data]),[['3',2468,'echo hello\r']]);
    assert.deepEqual(errors, []);
    console.log('PASS separate drafts, rejected send, Korean IME and next message');
  } finally { await browser?.close(); await app.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
