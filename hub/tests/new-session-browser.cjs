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
      await p.goto(app.url+'/#home',{waitUntil:'domcontentloaded',timeout:15000});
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
        state.usage={accounts:[{provider:'Claude'}]};
        state.features.terminalKinds={claude:true,codex:true,cursor:true,pwsh:false};
        openNewTermDrawer('D:/new draft',null,'codex');
      });
      assert.equal(await p.evaluate(()=>document.activeElement.value),'codex');
      assert.equal(await p.isDisabled('[name=k][value=pwsh]'),true);
      assert.equal(await p.isDisabled('[name=k][value=cursor]'),false);
      assert.equal(await p.locator('[name=k]').first().inputValue(),'claude');
      await p.click('.new-term-options summary');
      assert.ok(await p.isVisible('#nMeHost [name=fastMode]'));
      await p.click('.new-term-options summary');
      assert.ok(await p.locator('[data-nt-mode]').evaluateAll(buttons=>buttons.length===2&&buttons.every(button=>{
        const range=document.createRange();
        range.selectNodeContents(button);
        return new Set(Array.from(range.getClientRects(),r=>r.y)).size===1 && button.scrollWidth<=button.clientWidth;
      })));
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
      await p.keyboard.press('Escape');
      await p.locator('#nCwd').waitFor({state:'detached'});
      const sessionId='aaaaaaaa-bbbb-cccc-dddd-000000000001';
      await p.route('**/api/term/new',r=>r.fulfill({json:{ok:true,external:true}}));
      await p.evaluate(sessionId=>openNewTermDrawer('D:/new draft',null,'cmd','',{termId:'',sessionId}),sessionId);
      const sent=p.waitForRequest('**/api/term/new');
      await p.click('#nOk');
      const body=(await sent).postDataJSON();
      assert.deepEqual(body.windowParent,{termId:'',sessionId});
      assert.equal(body.kind,'cmd');
      assert.equal(body.skipPermissions,false);
      assert.equal(Object.hasOwn(body,'parentTermId'),false);
      assert.deepEqual(errors,[]);
      console.log('PASS new session and remote host return',width);
      await p.close();
    }
  } finally {await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
