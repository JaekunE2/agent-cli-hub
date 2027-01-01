'use strict';
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const b=await chromium.launch({args:['--disable-gpu']});
  let f;
  try {
    f=await require('./wiki-fixture')();
    for(const [width,tab] of [[320,'chat'],[390,'screen'],[1280,'chat']]){
      const mobile=width<760;
      const p=await b.newPage({viewport:{width,height:780},hasTouch:mobile,isMobile:mobile});
      p.setDefaultTimeout(6000);
      const errors=[],reads=[];
      p.on('pageerror',e=>errors.push(e.message));
      p.on('request',req=>{
        const u=new URL(req.url());
        if(u.pathname.endsWith('/session-groups/wiki'))reads.push(u.searchParams.get('id'));
      });
      await p.goto(f.url+'/?open=t:1&tab='+tab);
      const button=p.locator('#bar [data-session-wiki]');
      await button.waitFor();
      if(width===320)await p.evaluate(()=>applyStyle('sakuga'));
      assert.equal(await button.getAttribute('aria-label'),'Team · 그룹 위키');
      assert.deepEqual(reads,[]);
      const input=p.locator('[data-chat-prompt]').first();
      if(tab==='chat'){await input.fill('초안');await input.blur()}
      const box=await button.boundingBox();
      assert.ok(box.x>=0 && box.x+box.width<=width && (!mobile || (box.width>=44 && box.height>=44)));
      if(mobile)await button.tap();
      else await button.press('Enter');
      await p.locator('.group-note-preview').getByText('Start').first().waitFor();
      assert.deepEqual(reads,['a']);
      await p.keyboard.press('Escape');
      await p.locator('.wiki-layout').waitFor({state:'detached'});
      if(tab==='chat')assert.equal(await input.inputValue(),'초안');
      if(width===320){
        await p.setViewportSize({width,height:400});
        await input.focus();
        await p.locator('[data-chat-tools]').first().tap();
        await p.getByRole('menuitem',{name:'그룹 위키'}).tap();
        await p.locator('.group-note-preview').getByText('Start').first().waitFor();
        await p.keyboard.press('Escape');
        await p.locator('.wiki-layout').waitFor({state:'detached'});
        assert.equal(await input.inputValue(),'초안');
      }
      await p.evaluate(()=>{
        state.sessionGroups.groups[0].hasNote=false;
        queueHubPaint(true);
      });
      await button.waitFor({state:'hidden'});
      await p.evaluate(()=>{
        state.sessionGroups.groups[0].hasNote=true;
        state.sessionGroups.assignments={'term:99':'a'};
        state.terms[0].windowParent={termId:'99'};
        renderSide();
      });
      await button.waitFor();
      await p.evaluate(()=>{state.sessionGroups.assignments={};renderSide()});
      await button.waitFor({state:'hidden'});
      assert.deepEqual(errors,[]);
      console.log('PASS session wiki',width,tab);
      await p.close();
    }
  } finally {try{await b.close()}finally{await f?.close()}}
})().catch(e=>{console.error(e);process.exitCode=1});
