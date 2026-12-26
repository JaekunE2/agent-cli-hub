'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

(async()=>{
  const app = await require('./browser-fixture')({list:()=>[], hidden:()=>new Set()});
  const b = await chromium.launch({args:['--disable-gpu']});
  try {
    const p = await b.newPage({viewport:{width:1180,height:830}});
    p.setDefaultTimeout(6000);
    const errors = [];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(app.url+'/?open=appearance');
    await p.selectOption('#hubTheme','matrix');
    await p.evaluate(()=>{
      const frame=document.createElement('iframe');
      frame.id='testFrame';
      frame.srcdoc='<select><option>기본</option></select><button>확인</button>';
      const preview=document.createElement('iframe');
      preview.className='pv-frame';
      preview.srcdoc='<p>원본</p>';
      document.querySelector('#view').append(frame,preview);
    });
    const select=p.frameLocator('#testFrame').locator('select');
    await p.waitForFunction(()=>document.querySelector('#testFrame').contentDocument.querySelector('#hubSelectTheme')?.sheet);
    for (const color of ['light','dark','black','system']) {
      await p.selectOption('#hubTheme',color);
      assert(!await select.evaluate(()=>document.querySelector('#hubSelectTheme')));
      await p.selectOption('#hubTheme','matrix');
      await p.waitForFunction(()=>document.querySelector('#testFrame').contentDocument.querySelector('#hubSelectTheme')?.sheet);
      const read=()=>getComputedStyle(document.documentElement).getPropertyValue('--ax-bg').trim();
      const bg=await p.evaluate(read);
      assert(bg);
      assert.equal(await select.evaluate(read),bg);
      assert(await select.evaluate(()=>document.documentElement.dataset.theme==='dark'));
      assert(await p.locator('.pv-frame').first().evaluate(f=>!f.contentDocument.querySelector('#hubSelectTheme')));
      assert.equal(await p.locator('meta[name=theme-color]').getAttribute('content'),bg);
    }
    await p.selectOption('#hubTheme','dark');
    assert(!await select.evaluate(()=>document.querySelector('#hubSelectTheme')));
    await p.evaluate(()=>select({kind:'term',id:'2'},'term'));
    await p.waitForSelector('.xterm');
    const terminal=await p.locator('.xterm').first().elementHandle();
    for (const [theme,style,bg] of [['matrix','default','#020b06'],['matrix','sakuga','#020b06'],['black','default','#0e0e11'],['dark','default','#0e0e11']]) {
      assert(await terminal.evaluate((el,[theme,style,bg])=>{
        applyTheme(theme);
        applyStyle(style);
        return el.isConnected && [...themedTerminals].some(t=>t.element===el && t.options.theme.background===bg);
      },[theme,style,bg]));
    }
    assert.deepEqual(errors,[]);
    console.log('ASCII frame palette and in-place terminal switching OK');
  } finally { await b.close(); await app.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
