'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const run=require('./terminal-phase-fixture.cjs');
(async()=>{
  for(const width of [320,390,768,1280,1366])await run('codex',async ctx=>{
    const app=require('./chat-runtime-progress.cjs')(ctx);
    fs.writeFileSync(ctx.cli,fs.readFileSync(ctx.cli,'utf8').replace('작업 요청','긴 기록 · 0'));
    for(let i=1;i<34;i++)app.message(i%2?'assistant':'user','긴 기록 · '+i);
    const page=await ctx.open(width,async p=>{
      await p.emulateMedia({reducedMotion:'reduce',colorScheme:width===768?'light':'dark'});
      if(width===1366)await p.addInitScript(()=>localStorage.setItem('ach-session-filter','live'));
    });
    await page.setViewportSize({width,height:width===390?470:850});
    page.setDefaultTimeout(5500);
    const go=async()=>{
      await page.reload();
      await page.waitForFunction(()=>typeof booted!=='undefined'&&booted);
      if(width===320)await page.evaluate(()=>document.documentElement.lang='en');
      await ctx.show(page,'chat');
      await page.locator('.smart-switch:visible').waitFor();
      await page.waitForFunction(()=>state.chatEventsOnline?.());
    };
    await go();
    const id='f'.repeat(24);
    const code='[[HUB_PROGRESS|'+id+'|N|status]]';
    const samples=['',' For this and later requests ONLY when tagged, use '+code+'. Give a separate normal final reply.',
      ' For THIS request only: at milestones copy '+code+'. Give a separate normal final reply.',
      ' For THIS request only: copy '+code+' only alongside a tool call, or with 100 and your final reply.'
    ].map(text=>'› 요청 [Hub SMART '+id+']'+text);
    for(const input of samples){
      const view=await page.evaluate(line=>formatLiveTermPreview([
        ...line.replace('ffffffff','ffff\n    ffff').split('\n'),'실제 답변',
      ]),input);
      assert.equal(view,'› 요청\n실제 답변');
    }
    const toggle=page.locator('.smart-switch'), panel=page.locator('.chat-progress-host');
    const pct=n=>page.locator(`.smart-meter[aria-valuenow="${n}"]`).waitFor();
    assert.equal(await panel.isVisible(),false);
    const widthBefore = (await toggle.boundingBox()).width;
    await toggle.press('Space');
    await page.locator('.smart-switch:enabled[aria-checked=true]').waitFor();
    assert.equal((await toggle.boundingBox()).width,widthBefore);
    assert.ok(await toggle.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return r.left>=0 && r.right<=innerWidth && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }));
    const job=app.start();
    job.report(35,'원문 <img src=x>');
    await pct(35);
    if(width===1366){
      await page.locator('#side [data-rfilt=""]').click();
      assert.equal(await toggle.count(),1);
      assert.equal(await panel.count(),1);
      let reads=0;
      page.on('request',r=>{if(r.url().includes('/api/chat-progress'))reads++});
      await page.evaluate(()=>ChatProgress.refresh());
      assert.ok(reads>=1);
      assert.equal(await toggle.getAttribute('aria-checked'),'true');
      await pct(35);
      await page.locator('#side [data-rfilt="live"]').click();
      await pct(35);
      assert.equal(await toggle.count(),1);
    }
    await page.locator('.chat-progress-host button[aria-expanded=false]').first().press('Enter');
    await page.locator('.chat-reply-in textarea').fill('아직 입력 중');
    await page.evaluate(()=>{
      const s=document.querySelector('.chat-scroll');
      s.scrollTop=123;
      const r=new Range();r.selectNodeContents(s.querySelector('.msg'));
      getSelection().removeAllRanges();getSelection().addRange(r);
    });
    // A browser may synthesize a trailing newline for the rendered block.
    // Check the actual selected text and both DOM boundaries across a report.
    const selection=()=>page.evaluate(()=>{
      const s=document.querySelector('.chat-scroll'), msg=s.querySelector('.msg');
      const r=getSelection().getRangeAt(0);
      return [s.scrollTop,r.startContainer===msg,r.startOffset,r.endContainer===msg,r.endOffset,r.toString()];
    });
    const pos=await selection();
    assert.ok(pos[1] && pos[3] && pos[5].includes('긴 기록 · 0'));
    job.report(75,'두 번째');
    await pct(75);
    assert.deepEqual(await selection(),pos);
    assert.equal(await page.locator('.chat-reply-in textarea').inputValue(),'아직 입력 중');
    assert.equal(await panel.locator('img').count(),0);
    await go();
    await pct(75);
    assert.ok(await page.locator('.smart-log').isVisible());
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth && document.querySelector('.chat-scroll').clientHeight>60));
    ctx.write('\x1b[2J\x1b[HWould you like to run the following command?\r\n  $ mock\r\n› 1. Yes, proceed\r\n  2. No\r\nPress enter to confirm or esc to cancel');
    await ctx.until(async()=>(await ctx.overview()).responseKind==='approval');
    job.report(100,'완료');
    await page.locator('[data-status=approval].chat-progress-host').waitFor();
    await pct(75);
    ctx.write('\x1b[2J\x1b[H◦ Working (1s • esc to interrupt)\r\n');
    await ctx.until(async()=>(await ctx.overview()).status==='busy');
    job.done();
    await pct(100);
    const next=app.start();
    await page.locator('.smart-meter:not([aria-valuenow])').waitFor();
    const steps=panel.locator('.smart-steps li:not(.smart-empty)');
    assert.equal(await steps.count(),0);
    const picker=panel.locator('.smart-picker select');
    assert.equal(await picker.locator('option').count(),2);
    next.report(10,'설계 검토');
    next.report(30,'화면 구현');
    next.report(45,'[Test] 배포 확인');
    await pct(45);
    const values=()=>steps.locator('b').allTextContents();
    assert.deepEqual(await values(),['45%','30%','10%']);
    assert.equal(await steps.first().locator('.smart-tag').getAttribute('data-phase'),'test');
    assert.equal(await steps.first().locator('span:not(.smart-tag)').textContent(),'배포 확인');
    await picker.selectOption({index:1});
    assert.deepEqual(await values(),['100%','75%','35%']);
    next.report(25,'범위 변경');
    await pct(25);
    assert.deepEqual(await values(),['100%','75%','35%']);
    await picker.selectOption('');
    assert.deepEqual(await values(),['25%','45%','30%','10%']);
    assert.match(await panel.locator('.smart-divider').textContent(),/45% → 25%/);
    assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth));
    next.fail();
    await page.locator('[data-status=failed].chat-progress-host').waitFor();
    const follow=app.start();
    follow.report(5,'추가 요청');
    await pct(5);
    assert.deepEqual(await values(),['5%','25%','45%','30%','10%']);
    assert.match(await panel.locator('.smart-divider').first().textContent(),/25% → 5%/);
    follow.report(80,'마지막 확인');
    follow.done();
    await page.locator('[data-status=answered].chat-progress-host').waitFor();
    app.start().report(15,'별도 작업');
    await pct(15);
    assert.deepEqual(await values(),['15%']);
    await picker.selectOption({index:1});
    assert.equal((await values())[0],'80%');
    if(width!==320)assert.match(await picker.locator('option:checked').textContent(),/^응답 완료/);
    await toggle.click();
    await panel.waitFor({state:'hidden'});
    console.log('PASS Rust SMART · SSE, history, selection, status and keyboard',width);
  });
})().catch(e=>{console.error(e);process.exitCode=1});
