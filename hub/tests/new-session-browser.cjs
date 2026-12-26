'use strict';
const assert=require('node:assert/strict');
const {chromium}=require(process.env.HUB_PLAYWRIGHT||'playwright');
(async()=>{
  const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()});
  const browser=await chromium.launch({args:['--disable-gpu']});
  try {
    for (const width of [320,390,768,1280]) {
      const p=await browser.newPage({viewport:{width,height:780}});
      p.setDefaultTimeout(4000);
      const errors=[], hosts=[];
      p.on('pageerror',e=>errors.push(e.message));
      await p.route('**/api/remote-cli/**',r=>r.fulfill({json:{hosts,ok:true}}));
      await p.route('**/api/gpu/servers',r=>{
        const h={id:'new',name:'Test',remoteDir:'/workspace'};
        hosts.push(h);
        return r.fulfill({json:{...h,reachable:true}});
      });
      await p.goto(app.url+'/#home');
      await p.waitForFunction(()=>booted);
      await p.evaluate(()=>{
        const recent=state.recent;
        state.recent=[{cwd:'D:/old/.hub-worktrees/task-12345678'}];
        openNewTermDrawer('',null,'codex');
        state.recent=recent;
      });
      assert.equal(await p.inputValue('#nCwd'),'');
      assert.equal(await p.isChecked('#nWorktree'),false);
      await p.keyboard.press('Escape');
      await p.locator('#nCwd').waitFor({state:'detached'});
      await p.evaluate(()=>{
        state.features.localLlm=true;
        state.usage={accounts:[{provider:'Claude'},{provider:'ChatGPT'}]};
        openNewTermDrawer('D:/new draft',null,'codex');
      });
      assert.equal(await p.evaluate(()=>document.activeElement.value),'codex');
      await p.click('[data-nt-mode=chat]');
      assert.ok(await p.isChecked('#nStructured'));
      await p.click('[data-nt-mode=term]');
      await p.click('#nManageHosts');
      await p.click('[data-host-add]');
      await p.keyboard.press('Escape');
      await p.keyboard.press('Escape');
      assert.equal(await p.inputValue('#nCwd'),'D:/new draft');
      assert.equal(await p.inputValue('#nRemoteHost'),'');
      await p.click('#nManageHosts');
      await p.click('[data-host-add]');
      await p.fill('[data-gsrv-in=ssh]','test@fixture.invalid');
      await p.click('[data-gsrv-save]');
      await p.waitForFunction(()=>document.getElementById('nRemoteHost').value==='new');
      assert.equal(await p.inputValue('#nRemoteCwd'),'/workspace');
      assert.equal(await p.isDisabled('[data-nt-mode=chat]'),true);
      await p.selectOption('#nRemoteHost','');
      assert.equal(await p.inputValue('#nCwd'),'D:/new draft');
      assert.ok(await p.locator('.nt-launch .drw-foot').evaluate(e=>e.clientWidth>=e.scrollWidth));
      assert.deepEqual(errors,[]);
      console.log('PASS new session and remote host return',width);
    }
  } finally {await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
