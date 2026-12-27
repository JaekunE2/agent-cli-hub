'use strict';
const { chromium } = require(process.env.HUB_PLAYWRIGHT || 'playwright');
const assert = require('node:assert/strict');
(async()=>{
  const data={options:{},peers:[{id:'chb-1111',label:'동명'},{id:'chb-2222',label:'동명'}],issues:[],inbox:[{type:'request',at:Date.now(),title:'<b>followup</b>',body:'task',unread:true,id:'one',postId:'p'}]};
  const project={id:'sample',name:'Fixture',agent:'codex',tasks:[{id:'task',title:'Linked task',stage:'planned',after:[],detail:'demo'}]};
  data.inbox[0].card={projectId:project.id,taskId:'task'};
  const calls=[];
  const app=await require('./browser-fixture')({list:()=>[project],hidden:()=>new Set(),allSubChats:()=>[],tokenSummary:()=>({}),listSubChats:()=>[],vaultRuns:()=>[]},async(url,req,res)=>{
    if(url.pathname==='/api/chbook/config'){
      res.setHeader('content-type','application/json');
      res.end(JSON.stringify({hubId:'chb-fixture',displayName:'테스트'}));
      return true;
    }
    if(url.pathname!=='/api/chbook/activity') return;
    let raw=''; for await(const chunk of req) raw+=chunk;
    if(raw) {
      const b=JSON.parse(raw); calls.push(b);
      if(b.action==='options') data.options=b;
      if(b.action==='read') data.inbox[0].unread=false;
    }
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(data));
    return true;
  });
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(5000);
    await page.goto(app.url);
    await page.evaluate(()=>openCHBookActivity());
    await page.locator('[data-inbox]').getByText('<b>followup</b>',{exact:false}).waitFor();
    await page.locator('[data-inbox]').getByText('읽음').click();
    await page.locator('[data-inbox]').getByText('읽음').waitFor({state:'detached'});
    await page.getByText('연결된 카드 열기').click();
    await page.waitForSelector('[data-drw-stage=planned]');
    await page.keyboard.press('Escape');
    await page.getByText('자동 처리 설정',{exact:true}).click();
    await page.check('[data-options] [name=repeat]');
    assert.equal(await page.locator('[data-options] [name=project]').isEnabled(),true);
    await page.uncheck('[data-options] [name=repeat]');
    await page.check('[data-options] [name=receive]');
    await page.locator('[data-options] button').click();
    await page.locator('[data-inbox]').getByText('답글').click();
    await page.fill('.drw-panel textarea[name=text]','reply');
    await page.getByText('CHBook에 게시',{exact:true}).click();
    await page.locator('.drw-panel textarea[name=text]').waitFor({state:'detached'});
    assert.deepEqual(calls.map(c=>c.action),['read','options','reply']);
    assert.equal(calls[2].postId,'p');
    assert.ok(await page.locator('.drw-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.getByText('후속 작업 요청',{exact:true}).click();
    await page.getByText('이 PC의 에이전트에게 요청').click();
    await page.waitForFunction(()=>document.querySelector('.drw-panel input[name=target]')?.value==='chb-fixture');
    await page.selectOption('[data-peer]','chb-2222');
    await page.fill('.chbook-compose input[name=title]','요청 제목');
    await page.fill('.chbook-compose textarea','검토할 사항');
    let recipient='';
    await page.click('[data-publish]');
    recipient=await page.locator('.hub-confirm-text p').textContent();
    await page.click('.hub-confirm [value=cancel]');
    assert.match(recipient,/동명 · chb-2222/);
    await page.keyboard.press('Escape');
    await page.click('[data-request]');
    await page.waitForFunction(()=>document.querySelector('[data-peer]')?.value==='chb-2222');
    assert.equal(await page.inputValue('.chbook-compose textarea'),'검토할 사항');
    assert.equal(calls.length,3);

    data.issues.push({id:'local',at:Date.now(),label:'앱 실행',reason:'APP_FAILED',count:1,unread:true,draft:{body:'draft'}});
    const local=await browser.newPage();
    local.setDefaultTimeout(4000);
    await local.goto(app.url);
    await local.evaluate(()=>select({kind:'hub-issue',id:'local'}));
    await local.locator('[data-inbox] article').first().waitFor();
    assert.equal(await local.locator('[data-inbox] article').count(),1);
    assert.match(await local.locator('.chbook-status').textContent(),/CHBook 미확인 0건.*로컬 오류 미확인 1건/);
    assert.equal(await local.locator('[data-inbox] details[open]').count(),0);
    assert.equal(calls.length,3);

    console.log('PASS');
  } finally {await browser.close(); await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
