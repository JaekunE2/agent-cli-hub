'use strict';
const assert = require('node:assert/strict');
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./chat-session-fixture');

(async () => {
  const { app, data } = await fixture();
  const browser = await chromium.launch({args:['--disable-gpu']});
  const page = await browser.newPage({viewport:{width:1440,height:780},serviceWorkers:'block'});
  const errors = [], requests = [], lists = [];
  page.on('pageerror', e => errors.push(e.name));
  page.on('console', m => { if (m.type()==='error') errors.push(m.type()); });
  page.setDefaultTimeout(5000);
  const open = async (id, tab) => {
    await page.evaluate(([id, tab]) => select({ kind:'term', id }, tab), [id, tab]);
    await page.locator('#chatMsgsHost .msg.user').waitFor();
  };
  const hasTerm = () => page.evaluate(() => ACH_DOCK.sessionPanes().includes('term'));
  try {
    const item = { kind:'image', path:'sample.png', name:'sample.png', ext:'png', main:true };
    data.items = [{...item,name:'other.png',path:'other.png'},item];
    const result=data.messages.find(m=>m.ts&&m.role==='assistant');
    result.terminalEvents=[{at:Date.parse(result.ts),text:'check.py 완료'}];
    result.workResult={id:'checked',files:[],checks:[{command:'python check.py',count:1}]};
    await page.route('**/*',r=>{
      const url=new URL(r.request().url());
      if(url.origin!==app.url)return r.abort();
      if(url.pathname==='/api/term/send')errors.push('unexpected send');
      if(url.pathname==='/api/artifacts')lists.push(url.searchParams.get('session'));
      if(url.pathname==='/api/artifact-file'){
        requests.push([url.searchParams.get('session'),url.searchParams.get('path')]);
        return r.fulfill({contentType:'image/png',body:Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR9sAAAAASUVORK5CYII=','base64')});
      }
      return r.continue();
    });
    await page.goto(app.url+'/?t=fixture&open=t:2&tab=chat',{waitUntil:'domcontentloaded',timeout:15000});
    const prompt = page.locator('[data-chat-prompt]');
    await prompt.fill('보내지 않은 초안');
    const tools = page.locator('.msg-terminal-events,[data-work-result=checked]');
    const expanded = () => tools.evaluateAll(rows=>rows.map(el=>el.open));
    assert.match(await page.locator('.turn-ux-foot').innerText(),/도구 12건/);
    assert.deepEqual(await expanded(),[false,false]);
    const toggle=async()=>{for(const summary of await tools.locator('summary').all())await summary.click()};
    await toggle();
    assert.deepEqual(await expanded(),[true,true]);
    const sid=await page.evaluate(()=>currentSessionId());
    assert.deepEqual(lists,[]);
    await page.evaluate(it => ACH_PREVIEW.openArtifact(currentSessionId(), it), item);
    const picker = page.locator('[data-pv-pick]');
    const image=page.locator('[data-pv-body] img.pv-img');
    const selectedImage=()=>image.evaluate(async el=>{
      await el.decode();
      const q=new URL(el.src).searchParams;
      return [q.get('session'),q.get('path')];
    });
    assert.deepEqual(await selectedImage(),[sid,item.path]);
    assert.deepEqual(requests,[[sid,item.path]]);
    await open('1', 'split');
    assert.equal(await prompt.inputValue(), '');
    await prompt.fill('다른 세션의 초안');
    assert.equal(await picker.isVisible(), false);
    assert.equal(await tools.count(),0);
    assert.equal(await hasTerm(), true);
    await open('2');
    assert.equal(await prompt.inputValue(), '보내지 않은 초안');
    assert.deepEqual(await expanded(),[true,true]);
    assert.equal(await hasTerm(), false);
    // Last selection survives, but opening the file again requires explicit intent.
    assert.equal(await picker.isVisible(),false);
    assert.deepEqual(lists,[sid]);
    assert.equal(requests.length,1);
    await page.locator('.pv-rail [data-pv-side=preview]').click();
    assert.deepEqual(await selectedImage(),[sid,item.path]);
    assert.equal(await picker.inputValue(), 'art:sample.png');
    const loaded=requests.length;
    assert.ok(requests.every(([id,path])=>id===sid&&path===item.path));
    await page.locator('[data-pv-close]').click();
    await toggle();
    assert.deepEqual(await expanded(),[false,false]);
    await open('1');
    assert.equal(await hasTerm(), true);
    assert.equal(await prompt.inputValue(),'다른 세션의 초안');
    await open('2');
    assert.deepEqual(await expanded(),[false,false]);
    assert.equal(await picker.isVisible(), false);
    assert.deepEqual(lists,[sid,sid]);
    assert.equal(requests.length,loaded);
    assert.equal(await prompt.inputValue(),'보내지 않은 초안');
    assert.deepEqual(errors, []);
    console.log('PASS session drafts, dock and artifact restoration');
  } finally { await browser.close(); await app.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
