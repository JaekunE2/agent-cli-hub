'use strict';
const assert = require('node:assert/strict');
const {chromium} = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const fixture = require('./browser-fixture');

(async () => {
  let posts = 0;
  const chat = {id:'chat-1',title:'긴 제목을 가진 모바일 대화 1',cwd:'D:\\demo',agent:'local',
    account:'A',serverId:'demo',effort:'high',toolSeq:0,revision:1,status:'done',partial:'',
    messages:[{role:'user',text:'메시지 첫머리 '.repeat(18)}, {role:'assistant',text:'답변'}]};
  const app = await fixture({list:()=>[],hidden:()=>new Set()},async (u,req,res)=>{
    if (u.pathname === '/api/structured-chat' && req.method === 'POST') posts++;
    if (!['/api/local-llm/servers','/api/structured-chat'].includes(u.pathname)) return false;
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(u.pathname.endsWith('chat') ? chat :
      {servers:[{id:'demo',label:'장비',models:['A','B']}],efforts:['auto','high']}));
    return true;
  });
  const browser = await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [320,390,1200]) {
      const p = await browser.newPage({viewport:{width,height:470}});
      p.setDefaultTimeout(5000);
      await p.goto(app.url);
      await p.evaluate(c=>{
        state.sel={kind:'structured',id:c.id};
        mountStructuredChat(document.querySelector('#view'),viewGen,c);
      },chat);
      const input = p.locator('.chat-reply-in textarea');
      const layout = () => p.evaluate(() => {
        const rect = selector => document.querySelector('.chat-reply-in ' + selector).getBoundingClientRect();
        const send = rect('.chat-send-btn'), attach = rect('.filebtn');
        return [send.right, innerHeight-send.bottom, attach.left, innerHeight-attach.bottom];
      });
      const idle = await layout();
      await input.fill('첫 줄\n두 번째 줄');
      assert.deepEqual(await layout(), idle);
      const stop = p.locator('[data-structured-stop]');
      const chatHeight = () => p.locator('.chat-scroll').evaluate(node => node.clientHeight);
      const before = await chatHeight();
      await stop.evaluate(el => { el.hidden = false; });
      assert.deepEqual(await layout(), idle);
      assert.equal(await chatHeight(), before);
      await stop.evaluate(el => { el.hidden = true; });
      await input.fill('/model');
      await p.locator('.slash-menu:visible').waitFor();
      await input.press('Enter');
      await p.selectOption('[data-local-run-settings] [name=model]','B');
      await p.locator('[data-local-run-settings] button[type=submit]').click({trial:true});
      assert.ok(await p.locator('.chat-scroll').evaluate(el=>el.clientHeight>60));
      await p.click('[data-run-close]');
      assert.equal(await p.locator('[data-structured-model]').textContent(),'A');
      await input.fill('/home/demo/경로');
      assert.equal(await p.locator('.slash-menu:visible').count(),0);
      await p.click('[data-msg-action=quote]');
      assert.ok(await p.locator('[data-structured-quote-text]').evaluate(el=>{
        const r=document.createRange();
        r.setStart(el.firstChild,0);
        r.setEnd(el.firstChild,2);
        return el.textContent.startsWith('#1') && r.getBoundingClientRect().left>=el.getBoundingClientRect().left;
      }), '참조 번호와 작성자 표시');
      await p.click('[data-structured-quote-clear]');
      assert.equal(await input.inputValue(),'/home/demo/경로');
      await p.click('[data-structured-verify]');
      await p.getByText('이 대화 삭제',{exact:true}).click();
      assert.ok(await p.locator('dialog[open] [autofocus]').evaluate(el=>el===document.activeElement));
      await p.keyboard.press('Escape');
      assert.equal(posts,0);
      await p.close();
      console.log('PASS local slash, settings, quote and safe cancel',width);
    }
  } finally { await browser.close(); await app.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
